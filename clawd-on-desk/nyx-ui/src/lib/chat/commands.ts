// Persona commands typed into the chat ("switch to neko", "list personas").
// Port of tryHandleAsCommand, matchByRegex, classifyIntentWithLLM and
// pickAdapterByKeyword from minicpm-chat-renderer.js. `payload` is chat.getI18n()
// (minicpm-i18n.js getMinicpmI18nPayload: patterns arrive as { source, flags }).

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
export type I18nPayload = {
  lang?: string;
  strings?: Record<string, string>;
  commandPatterns?: Record<string, unknown>;
  classifierPrompt?: string;
} | null | undefined;
export type AdapterItem = { name?: string; path: string; aliases?: unknown[]; displayName?: string; missing?: boolean };
export type CommandResult = { ok: boolean; text: string; resetHistory?: boolean; persona?: string };
export type LoadAdapter = (path: string | null) => Promise<{ ok: boolean; error?: string; persona?: string } | null | undefined>;
type Intent = { intent: "status" } | { intent: "list" } | { intent: "off" } | { intent: "switch"; keyword: string };

const EN: Record<string, string> = {
  chatStatusWithAdapter: "Currently {model}, with the {adapter} LoRA loaded (persona: {persona})",
  chatStatusNoAdapter: "Currently {model}, no LoRA loaded (persona: {persona})",
  chatUpdateApplyFail: "Update failed: {err}",
  chatAdapterListEmpty: "No personas configured.",
  chatAdapterListIntro: "Available personas:",
  chatAdapterListItem: "• {name}",
  chatAdapterOff: "Switched off; back to the base model",
  chatAdapterSwitched: "Switched to {name}",
  chatAdapterNotFound: "Couldn't find a persona matching \"{keyword}\"",
  chatAdapterSwitching: "Switching to {name}…",
  chatAdapterUnloading: "Unloading the persona…",
  chatSidecarUnknownError: "Unknown sidecar error",
};

const DISABLE_ADAPTER_KEYWORDS = new Set(["base", "default", "vanilla", "plain", "original", "원본", "기본", "순정", "디폴트", "素", "デフォルト", "オリジナル", "ベース"]);
const TRAILING_PARTICLES = /(よ|ね|ぞ|だ|です|요|네)+$/u;

export function deserializePatterns(serialized: Record<string, unknown> | undefined): Record<string, RegExp | null> {
  const out: Record<string, RegExp | null> = {};
  for (const key of Object.keys(serialized || {})) {
    const v = (serialized as Record<string, unknown>)[key] as { source?: unknown; flags?: unknown } | null;
    if (v && typeof v === "object" && typeof v.source === "string") {
      try { out[key] = new RegExp(v.source, typeof v.flags === "string" ? v.flags : ""); } catch { out[key] = null; }
    }
  }
  return out;
}

export function pickAdapterByKeyword(items: AdapterItem[], kw: string): AdapterItem | null {
  const probe = (kw || "").toLowerCase().trim();
  if (!probe) return null;
  const visible = items.filter((it) => !it.missing);
  const aliases = (it: AdapterItem) => (Array.isArray(it.aliases) ? it.aliases : []).map((a) => String(a).toLowerCase());
  for (const it of visible) if (aliases(it).some((a) => a === probe)) return it;
  for (const it of visible) if (aliases(it).some((a) => a && (a.includes(probe) || probe.includes(a)))) return it;
  for (const it of visible) {
    const dn = String(it.displayName || "").toLowerCase();
    if (dn && (dn.includes(probe) || probe.includes(dn))) return it;
  }
  for (const it of visible) if (String(it.name || "").toLowerCase().includes(probe)) return it;
  return null;
}

export function createCommands(o: { url: string; fetchImpl?: FetchLike; payload: I18nPayload; loadAdapter: LoadAdapter }) {
  const fetchImpl = o.fetchImpl ?? ((u: string, i?: RequestInit) => fetch(u, i));
  const rgx = deserializePatterns(o.payload?.commandPatterns);
  const hints = rgx.hints ?? null;
  const classifierPrompt = o.payload?.classifierPrompt || "";
  const strings = o.payload?.strings || {};
  const t = (key: string, params?: Record<string, unknown>) => {
    const raw = strings[key] ?? EN[key] ?? key;
    return params ? raw.replace(/\{(\w+)\}/g, (_m, n: string) => (params[n] != null ? String(params[n]) : "")) : raw;
  };

  function matchByRegex(text: string): Intent | null {
    if (rgx.status?.test(text)) return { intent: "status" };
    if (rgx.list?.test(text)) return { intent: "list" };
    if (rgx.off?.test(text)) return { intent: "off" };
    if (rgx.off2?.test(text)) return { intent: "off" };
    const m = rgx.swap ? text.match(rgx.swap) : null;
    if (m) {
      const candidate = (m[2] || m[1] || "").trim();
      const kw = candidate.replace(TRAILING_PARTICLES, "").trim();
      if (kw) return { intent: "switch", keyword: kw };
    }
    return null;
  }

  async function classifyIntentWithLLM(text: string, token?: string): Promise<Intent | null> {
    const resp = await fetchImpl(o.url + "/api/chat", {
      method: "POST",
      // With the gateway token Claude classifies while it is connected; the local model when it is not.
      headers: token ? { "Content-Type": "application/json", "X-Nyx-Token": token } : { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: text }], system: classifierPrompt, stream: false, max_new_tokens: 16,
        thinking: false, temperature: 0, top_p: 1, repetition_penalty: 1.0, silent: true, disable_adapter: true,
      }),
    });
    if (!resp.ok) return null;
    const d = (await resp.json()) as { content?: string };
    let reply = (d.content || "").trim();
    reply = reply.split(/\r?\n/)[0].replace(/^[`'"“”‘’]+|[`'"“”‘’.。]+$/g, "").trim();
    if (reply.includes("→")) reply = (reply.split("→").pop() || "").trim();
    if (/\bNONE\b/i.test(reply)) return null;
    if (/\bLIST_ADAPTER\b/i.test(reply)) return { intent: "list" };
    if (/\bDISABLE_ADAPTER\b/i.test(reply)) return { intent: "off" };
    if (/\bSTATUS\b/i.test(reply)) return { intent: "status" };
    const m = reply.match(/SWITCH_TO\s*=\s*([^\s,。]+)/i);
    if (m) {
      const kw = m[1].replace(/[「」『』"'“”‘’.。]/g, "").trim();
      if (kw) return { intent: "switch", keyword: kw };
    }
    return null;
  }

  async function adapters(): Promise<{ items: AdapterItem[]; current: string | null }> {
    const d = (await (await fetchImpl(o.url + "/api/adapters")).json()) as { items?: AdapterItem[]; current?: string | null };
    return { items: Array.isArray(d?.items) ? d.items : [], current: d?.current ?? null };
  }

  async function runStatus(): Promise<CommandResult> {
    const d = (await (await fetchImpl(o.url + "/api/health")).json()) as { persona?: string; model_name?: string; adapter?: string | null };
    const persona = d.persona || "default";
    const model = d.model_name || "(unknown)";
    const adapter = d.adapter ? d.adapter.split(/[\\/]/).pop() : null;
    return { ok: true, text: adapter ? t("chatStatusWithAdapter", { model, adapter, persona }) : t("chatStatusNoAdapter", { model, persona }) };
  }

  async function runList(): Promise<CommandResult> {
    const d = await adapters();
    if (!d.items.length) return { ok: true, text: t("chatAdapterListEmpty") };
    const lines = d.items.map((a) => t("chatAdapterListItem", { name: a.name }) + (a.path === d.current ? "  ←" : ""));
    return { ok: true, text: t("chatAdapterListIntro") + "\n" + lines.join("\n") };
  }

  async function runOff(progress: (text: string) => Promise<void>): Promise<CommandResult> {
    await progress(t("chatAdapterUnloading"));
    const d = await o.loadAdapter(null);
    if (!d || !d.ok) return { ok: false, text: t("chatUpdateApplyFail", { err: d?.error || t("chatSidecarUnknownError") }) };
    return { ok: true, text: t("chatAdapterOff"), resetHistory: true, persona: "default" };
  }

  async function runSwitch(keyword: string, progress: (text: string) => Promise<void>): Promise<CommandResult> {
    const kw = (keyword || "").toLowerCase().trim();
    if (DISABLE_ADAPTER_KEYWORDS.has(kw)) return runOff(progress);
    const d = await adapters();
    if (!d.items.length) return { ok: true, text: t("chatAdapterListEmpty") };
    const pick = pickAdapterByKeyword(d.items, kw);
    if (!pick) return { ok: true, text: t("chatAdapterNotFound", { keyword }) };
    const label = pick.displayName || pick.name || pick.path;
    if (pick.path === d.current) return { ok: true, text: t("chatAdapterSwitched", { name: label }) };
    await progress(t("chatAdapterSwitching", { name: label }));
    const sd = await o.loadAdapter(pick.path);
    if (!sd || !sd.ok) return { ok: false, text: t("chatUpdateApplyFail", { err: sd?.error || t("chatSidecarUnknownError") }) };
    return { ok: true, text: t("chatAdapterSwitched", { name: label }), resetHistory: true, persona: sd.persona || "default" };
  }

  function dispatch(intent: Intent, progress: (text: string) => Promise<void>): Promise<CommandResult> {
    if (intent.intent === "status") return runStatus();
    if (intent.intent === "list") return runList();
    if (intent.intent === "off") return runOff(progress);
    return runSwitch(intent.keyword, progress);
  }

  /** A command result, or null when the text is ordinary chat. */
  /** `token` is the gateway token, or nothing in Incognito so the message stays on this PC. */
  async function tryHandle(text: string, onProgress?: (text: string) => Promise<void> | void, token?: string): Promise<CommandResult | null> {
    const msg = text.trim();
    if (!msg) return null;
    const progress = async (s: string) => { await onProgress?.(s); };
    const stage1 = matchByRegex(msg);
    if (stage1) return dispatch(stage1, progress);
    if (hints && classifierPrompt && msg.length <= 50 && hints.test(msg)) {
      try {
        await progress("…");
        const intent = await classifyIntentWithLLM(msg, token);
        if (intent) return dispatch(intent, progress);
      } catch {
        // The classifier is optional; fall through to chat.
      }
    }
    return null;
  }

  return { tryHandle };
}
export type Commands = ReturnType<typeof createCommands>;

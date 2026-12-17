// Speech-to-text through the gateway's whisper endpoints. Port of minicpm-ptt.js.
type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
const defaultFetch: FetchLike = (u, i) => fetch(u, i);

export async function prepare(url: string, fetchImpl: FetchLike = defaultFetch): Promise<void> {
  const status = (await (await fetchImpl(url + "/api/stt/status")).json()) as { status?: string };
  if (status.status !== "ready") {
    const prep = await fetchImpl(url + "/api/stt/prepare", { method: "POST" });
    const body = (await prep.json()) as { error?: string };
    if (!prep.ok) throw new Error(body.error || "speech-to-text unavailable");
  }
}

export async function transcribe(
  url: string,
  wav: ArrayBuffer | Blob,
  o: { language?: string; ready?: Promise<void>; signal?: AbortSignal; fetchImpl?: FetchLike } = {},
): Promise<string> {
  const fetchImpl = o.fetchImpl ?? defaultFetch;
  await (o.ready || prepare(url, fetchImpl));
  const query = o.language ? "?language=" + encodeURIComponent(o.language) : "";
  const r = await fetchImpl(url + "/api/transcribe" + query, {
    signal: o.signal,
    method: "POST",
    headers: { "Content-Type": "audio/wav" },
    body: wav,
  });
  const body = (await r.json()) as { text?: string; error?: string };
  if (!r.ok) throw new Error(body.error || "transcribe failed: " + r.status);
  return String(body.text || "").trim();
}

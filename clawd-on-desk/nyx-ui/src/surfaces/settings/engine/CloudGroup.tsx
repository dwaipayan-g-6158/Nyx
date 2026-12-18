import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { CloudIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { StringKey, T } from "@/i18n";
import type { NyxBridge } from "@/lib/bridge";
import { createCloudApi, type CloudState } from "@/lib/bridge/cloud";
import { ChoiceSelect, Group, Row, SwitchRow } from "../ui";

const COOLDOWN_TEXT: Record<string, StringKey> = {
  rate_limit: "settings.cloud.statusRateLimit",
  overloaded: "settings.cloud.statusOverloaded",
  server: "settings.cloud.statusServer",
};

function isCloudState(value: unknown): value is CloudState {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<CloudState>;
  return typeof s.enabled === "boolean" && typeof s.configured === "boolean" && typeof s.model === "string" && Array.isArray(s.models);
}

function isOk(result: unknown): boolean {
  return !!result && typeof result === "object" && (result as { ok?: unknown }).ok === true;
}

// The host's own sentence for a refusal (it is fixed text, never an error's), or ours when the call was rejected or answered nothing.
function failureText(result: unknown, t: T, fallback: StringKey): string {
  if (!result || typeof result !== "object" || (result as { ok?: unknown }).ok !== false) return t(fallback);
  const { code, message } = result as { code?: unknown; message?: unknown };
  const text = typeof message === "string" && message.trim() ? message : t(fallback);
  return code === "auth" ? text + " " + t("settings.cloud.authHint") : text;
}

// What the owner sees about Claude's health. A gateway that is null, off or unconfigured while the
// switch is on is not "Ready": the host has the setting but the engine does not.
function statusText(state: CloudState, t: T): string {
  if (!state.enabled) return t("settings.cloud.statusOff");
  const gateway = state.gateway;
  switch (gateway?.state) {
    case "ready":
      return t("settings.cloud.statusReady");
    case "cooldown":
      return t(COOLDOWN_TEXT[gateway.reason ?? ""] ?? "settings.cloud.statusCooldown");
    case "invalid_key":
      return t("settings.cloud.statusInvalidKey");
    case "billing":
      return t("settings.cloud.statusBilling");
    case "bad_model":
      return t("settings.cloud.statusBadModel");
    case "unavailable":
      return t("settings.cloud.statusSdk");
    default:
      return t("settings.cloud.statusUnavailable");
  }
}

function Notice({ children }: { children: string }) {
  return (
    <p role="alert" className="px-4 py-3 text-[13px] text-[color:var(--nyx-danger)]">
      {children}
    </p>
  );
}

// The key is only ever the input's own value: an uncontrolled field, read once on submit and
// cleared when the host has taken it. Nothing here keeps it in state or renders it.
function KeyForm({ labelId, descId, busy, connecting, t, onConnect }: {
  labelId: string;
  descId: string;
  busy: boolean;
  connecting: boolean;
  t: T;
  /** Resolves true when the field should be emptied (the key was saved). */
  onConnect(apiKey: string): Promise<boolean>;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [filled, setFilled] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const apiKey = field.current ? field.current.value.trim() : "";
    if (!apiKey || busy) return;
    if ((await onConnect(apiKey)) && field.current) {
      field.current.value = "";
      setFilled(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex items-center gap-2">
      <Input
        ref={field}
        type="password"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        placeholder={t("settings.cloud.keyPlaceholder")}
        aria-labelledby={labelId}
        aria-describedby={descId}
        disabled={busy}
        onChange={(event) => setFilled(event.target.value.trim() !== "")}
        className="h-8 w-52"
      />
      <Button type="submit" size="sm" disabled={busy || !filled}>
        {connecting ? t("settings.cloud.connecting") : t("settings.cloud.connect")}
      </Button>
    </form>
  );
}

type Busy = null | "connect" | "change";

export function CloudGroup({ bridge, t, onSettingsChanged }: {
  bridge: NyxBridge;
  t: T;
  /** Called after every attempt to change Claude's settings: the host writes prefs the Settings snapshot must re-read. */
  onSettingsChanged(): unknown;
}) {
  const api = useMemo(() => createCloudApi(bridge), [bridge]);
  const [state, setState] = useState<CloudState | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  // Two clicks in one task run before React re-renders, so both read busy as null: this ref is what stops the second.
  const changing = useRef(false);
  // Each read takes a number; only the newest one may change the screen, and unmounting retires them all.
  const epoch = useRef(0);

  // Resolves the state it showed, or null when the answer was unusable or a newer read took over.
  // An unusable answer never replaces a state that is already on screen.
  const read = useCallback(async (call: () => Promise<unknown>): Promise<CloudState | null> => {
    const mine = ++epoch.current;
    let next: unknown;
    try {
      next = await call();
    } catch {
      next = undefined;
    }
    if (mine !== epoch.current) return null;
    if (!isCloudState(next)) {
      setUnreadable(true);
      return null;
    }
    setUnreadable(false);
    setState(next);
    return next;
  }, []);

  useEffect(() => {
    void (async () => {
      const loaded = await read(() => api.getState());
      // refresh can take a while (it tests the key); the state above is already on screen.
      if (loaded?.configured) await read(() => api.refresh());
    })();
    return () => {
      epoch.current += 1;
    };
  }, [api, read]);

  async function connect(apiKey: string): Promise<boolean> {
    setBusy("connect");
    setNotice(null);
    let result: unknown;
    try {
      result = await api.connect(apiKey);
    } catch {
      result = undefined;
    }
    setNotice(isOk(result) ? null : failureText(result, t, "settings.cloud.connectFailed"));
    // A refusal can still have saved the key ("saved, but Claude could not be switched on"): show what the host has now.
    const next = await read(() => api.getState());
    setBusy(null);
    void onSettingsChanged();
    return isOk(result) || next?.configured === true;
  }

  // Resolves false when another change is still running and this one did nothing.
  async function change(call: () => Promise<unknown>): Promise<boolean> {
    if (busy || changing.current) return false;
    changing.current = true;
    setBusy("change");
    setNotice(null);
    let result: unknown;
    try {
      result = await call();
    } catch {
      result = undefined;
    }
    if (!isOk(result)) setNotice(failureText(result, t, "settings.cloud.changeFailed"));
    await read(() => api.getState());
    changing.current = false;
    setBusy(null);
    void onSettingsChanged();
    return true;
  }

  // The ref, not `busy`, says a call is running: a click or Escape in the task of the confirming click still sees busy as null.
  function setRemoveDialog(open: boolean) {
    if (!changing.current) setConfirmingRemove(open);
  }

  // The dialog stays open while the call runs and closes when it ends, whatever it answered: a refusal's
  // message shows in the group below, which the open dialog would hide. A click that did nothing closes nothing.
  async function remove() {
    if (await change(() => api.disconnect())) setConfirmingRemove(false);
  }

  const title = t("settings.cloud.title");
  // The apply row above belongs to the profile group and has no bottom margin of its own.
  if (!state) {
    return (
      <Group title={title} className="mt-6">
        {unreadable ? (
          <Notice>{t("settings.cloud.loadFailed")}</Notice>
        ) : (
          <div className="p-4" aria-hidden="true">
            <Skeleton className="h-10 w-full" />
          </div>
        )}
      </Group>
    );
  }

  return (
    <Group title={title} className="mt-6">
      <Row label={t("settings.cloud.disclosure")} description={t("settings.cloud.disclosureDesc")} icon={<CloudIcon aria-hidden="true" />} />
      {state.configured ? (
        <>
          <Row
            label={t("settings.cloud.keyLabel")}
            description={state.keyHint ? t("settings.cloud.keyEnding", { hint: state.keyHint }) : t("settings.cloud.keySaved")}
          >
            <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => setConfirmingRemove(true)}>
              {t("settings.cloud.remove")}
            </Button>
          </Row>
          <SwitchRow
            label={t("settings.cloud.switchLabel")}
            description={t("settings.cloud.switchDesc")}
            checked={state.enabled}
            disabled={busy !== null}
            onChange={(next) => void change(() => api.setEnabled(next))}
          />
          <Row label={t("settings.cloud.model")} description={t("settings.cloud.modelDesc")}>
            {({ labelId }) => (
              <ChoiceSelect
                value={state.model}
                options={state.models.map((m) => ({ value: m.id, label: m.label }))}
                onChange={(next) => void change(() => api.setModel(next))}
                labelledBy={labelId}
              />
            )}
          </Row>
          <Row label={t("settings.cloud.status")} description={statusText(state, t)} />
        </>
      ) : (
        <Row label={t("settings.cloud.keyLabel")} description={t("settings.cloud.keyDesc")}>
          {({ labelId, descId }) => (
            <KeyForm labelId={labelId} descId={descId} busy={busy !== null} connecting={busy === "connect"} t={t} onConnect={connect} />
          )}
        </Row>
      )}
      {notice ? <Notice>{notice}</Notice> : null}
      <Dialog open={confirmingRemove} onOpenChange={setRemoveDialog}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{t("settings.cloud.removeConfirmTitle")}</DialogTitle>
            <DialogDescription>{t("settings.cloud.removeConfirmBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy !== null} onClick={() => setRemoveDialog(false)}>
              {t("settings.cloud.removeCancel")}
            </Button>
            <Button variant="destructive" disabled={busy !== null} onClick={() => void remove()}>
              {t("settings.cloud.removeConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Group>
  );
}

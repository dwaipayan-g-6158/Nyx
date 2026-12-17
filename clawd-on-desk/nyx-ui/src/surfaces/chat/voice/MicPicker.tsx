import { useEffect, useState } from "react";
import { listMics, type Mic } from "@/lib/chat/devices";
import type { VoicePrefsStore } from "@/lib/chat/voice-prefs";

export const selectClass =
  "h-8 w-full min-w-0 rounded-md border border-border bg-background px-2 text-[13px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40";

// Lists microphones and follows devicechange; a chosen device that disappears
// falls back to the system default with a notice.
export function MicPicker({ prefs, media }: { prefs: VoicePrefsStore; media?: MediaDevices }) {
  const [mics, setMics] = useState<Mic[]>([]);
  const [chosen, setChosen] = useState(prefs.get().micId);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const m = media ?? navigator.mediaDevices;
    if (!m) return;
    let live = true;
    let known: Mic[] = [];
    const refresh = async () => {
      let list: Mic[] = [];
      try { list = await listMics(m); } catch { list = []; }
      if (!live) return;
      const id = prefs.get().micId;
      if (id && !list.some((x) => x.deviceId === id)) {
        const gone = known.find((x) => x.deviceId === id)?.label || "Your microphone";
        prefs.set({ micId: "" });
        setChosen("");
        setNotice(gone + " was unplugged. Using the default microphone.");
      }
      known = list;
      setMics(list);
    };
    void refresh();
    m.addEventListener?.("devicechange", refresh);
    return () => { live = false; m.removeEventListener?.("devicechange", refresh); };
  }, [media, prefs]);

  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-medium text-muted-foreground" htmlFor="nyx-mic">Microphone</label>
      <select
        id="nyx-mic"
        aria-label="Microphone"
        className={selectClass}
        value={mics.some((x) => x.deviceId === chosen) ? chosen : mics[0]?.deviceId ?? ""}
        onChange={(e) => { prefs.set({ micId: e.target.value }); setChosen(e.target.value); setNotice(""); }}
        disabled={!mics.length}
      >
        {mics.map((x) => (
          <option key={x.deviceId} value={x.deviceId}>{x.label}</option>
        ))}
      </select>
      {notice ? <p role="status" className="text-xs text-amber-600 dark:text-amber-300">{notice}</p> : null}
    </div>
  );
}

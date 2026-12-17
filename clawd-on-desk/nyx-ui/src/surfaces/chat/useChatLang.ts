// The display language of the chat window: the stored choice in Settings (resolved like the rest
// of nyx-ui) and, while the window is open, the host's chat:lang push when it changes.
import { useEffect, useState } from "react";
import { resolveLang, type Lang } from "@/i18n";
import type { NyxBridge } from "@/lib/bridge";

export function useChatLang(bridge: NyxBridge): Lang {
  const [lang, setLang] = useState<Lang>("en");
  useEffect(() => {
    let alive = true;
    const load = () => {
      bridge.settings.getSnapshot().then(
        (snapshot) => {
          const stored = (snapshot as { lang?: unknown } | null | undefined)?.lang;
          if (alive) setLang(resolveLang(typeof stored === "string" ? stored : "system", navigator.language));
        },
        () => {},
      );
    };
    load();
    const off = bridge.on("chat", "lang", load);
    return () => { alive = false; off(); };
  }, [bridge]);
  return lang;
}

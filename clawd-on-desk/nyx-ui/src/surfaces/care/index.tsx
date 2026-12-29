import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { NyxBridge } from "@/lib/bridge";
import { createCareApi, type CareButton, type CareCard } from "@/lib/bridge/care";
import { useFitHeight } from "@/lib/useFitHeight";
import { cn } from "@/lib/utils";
import "./care.css";

// The first is the primary one. src/nyx-ui-care.js takes no other answer for the kind.
const BREAK: [CareButton, string][] = [["break", "Taking a break"], ["later", "In 10 min"], ["no", "Not now"]];
const BUTTONS: Record<CareCard["kind"], [CareButton, string][]> = {
  break: BREAK,
  meeting: BREAK,
  water: [["had", "Had some"], ["no", "Not now"]],
  late: [["night", "Good night"]],
  welcome: [],
};

export default function CareSurface({ bridge }: { bridge: NyxBridge }) {
  const api = useRef(createCareApi(bridge)).current;
  const [card, setCard] = useState<CareCard | null | undefined>(undefined); // undefined until the host has said
  const [answered, setAnswered] = useState(false);
  const fit = useFitHeight(bridge, 360, 360);

  useEffect(() => {
    const off = api.onChanged((state) => {
      setCard(state.card);
      setAnswered(false);
    });
    api.state().then(
      (state) => setCard(state?.card ?? null),
      () => setCard(null),
    );
    return off;
  }, [api]);

  if (card === undefined) return null;
  if (!card) return <h1 className="sr-only">No card right now</h1>;

  // One answer per card: the buttons come back only with the next card, or when the host could not be reached.
  const send = (call: () => Promise<unknown>) => {
    setAnswered(true);
    call().catch(() => setAnswered(false));
  };
  const answer = (button: CareButton) => send(() => api.answer(button));
  const buttons = BUTTONS[card.kind];
  const lines = card.text.split("\n");
  const dismiss = () => (buttons.some(([button]) => button === "no") ? answer("no") : send(() => bridge.app.closeSurface()));

  return (
    <section ref={fit} className={cn("care-card relative px-4", buttons.length ? "pt-3.5 pb-3" : "py-5")} aria-labelledby="care-title">
      <Button
        variant="ghost"
        size="icon-sm"
        className={cn("absolute right-2 text-muted-foreground", buttons.length ? "top-2" : "top-[15px]")}
        aria-label="Dismiss"
        disabled={answered}
        onClick={dismiss}
      >
        <X />
      </Button>

      <h1 id="care-title" className="pr-8 text-base leading-[22px] font-semibold tracking-[-0.01em] text-balance break-words">
        {lines.length > 1 ? lines.map((line, index) => (
          // A verse: a line too long for the card goes on indented, so that it does not look like the next one.
          <span key={index} className="block pl-3 -indent-3">{index ? "\n" + line : line}</span>
        )) : card.text}
      </h1>
      {card.author ? <p className="mt-1 text-xs leading-4 text-muted-foreground">{card.author}</p> : null}
      {card.intro ? <p className="mt-2 text-xs leading-4 text-muted-foreground">{card.intro}</p> : null}

      {buttons.length ? (
        <div className="mt-3 flex items-center gap-1">
          {buttons.map(([button, label], index) => (
            <Button
              key={button}
              variant={index ? "ghost" : "default"}
              size="sm"
              className={cn("rounded-full", index ? "text-muted-foreground" : "mr-auto px-3.5")}
              disabled={answered}
              onClick={() => answer(button)}
            >
              {label}
            </Button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

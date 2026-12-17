import { useEffect, useState } from "react";
import { Check, ListPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { NyxBridge } from "@/lib/bridge";
import type { BriefItem } from "./types";

/**
 * The host's itemKey (src/nyx-call-tasks.js): the first 12 hex digits of sha1("kind|start_ms|quote").
 * The call record keeps the task an item became under this key, so it tells the button its state.
 */
export async function itemKey(item: Pick<BriefItem, "kind" | "start_ms" | "quote">): Promise<string> {
  const text = [item.kind, item.start_ms, item.quote].join("|");
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("").slice(0, 12);
}

type Props = {
  bridge: Pick<NyxBridge, "invoke">;
  callId: string;
  /** Position of the item in the stored brief's items, which is what the host takes. */
  index: number;
  item: BriefItem;
  /** The call's task ids by item key (brief.get). */
  taskIds?: Record<string, string>;
};

/** "Add to tasks" for one commitment; "In tasks" once the host has made the task. */
export default function AddToTasks({ bridge, callId, index, item, taskIds }: Props) {
  // What this button is for. Rows are keyed by position, so the same component instance can be
  // handed another call's item: everything learned below is remembered against this signature.
  const signature = [callId, index, item.kind, item.start_ms, item.quote].join("|");
  const [key, setKey] = useState<{ signature: string; value: string } | null>(null);
  const [addedFor, setAddedFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    void itemKey(item).then((value) => {
      if (current) setKey({ signature, value });
    });
    return () => {
      current = false;
    };
  }, [signature]);

  const known = key !== null && key.signature === signature ? key.value : null;
  const inTasks = addedFor === signature || (known !== null && Boolean(taskIds?.[known]));

  async function add() {
    setBusy(true);
    try {
      await bridge.invoke("brief", "addTask", { id: callId, index });
      setAddedFor(signature);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={inTasks || busy}
      className={inTasks ? "text-muted-foreground disabled:opacity-100" : undefined}
      aria-label={inTasks ? "In tasks" : "Add to tasks: " + item.text}
      onClick={() => void add()}
    >
      {inTasks ? <Check aria-hidden="true" /> : <ListPlus aria-hidden="true" />}
      {inTasks ? "In tasks" : "Add to tasks"}
    </Button>
  );
}

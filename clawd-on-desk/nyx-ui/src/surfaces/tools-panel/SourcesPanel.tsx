import { FileText, Paperclip, ScanText, X } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { ATTACH_CHARS } from "@/lib/chat/documents";

type SourceSession = {
  getState(): { attached: number };
  subscribe(cb: () => void): () => void;
  attach(text: string, kind: string): number;
  detach(): void;
};

export function SourcesPanel({ chat, session }: { chat: { readContext(kind: "file" | "snip"): Promise<string | null> }; session: SourceSession }) {
  const attached = useSyncExternalStore(session.subscribe, () => session.getState().attached);
  const [text, setText] = useState("");
  const [original, setOriginal] = useState<{ text: string; kind: "file" | "snip" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const read = async (kind: "file" | "snip") => {
    setBusy(true);
    setError("");
    try {
      const got = await chat.readContext(kind);
      if (typeof got === "string" && got.trim()) {
        const capped = got.slice(0, ATTACH_CHARS);
        setText(capped);
        setOriginal({ text: capped, kind });
      } else if (got !== null && got !== undefined) {
        setError("No readable text found.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that source");
    } finally {
      setBusy(false);
    }
  };

  const attach = () => {
    // Editing the preview of a file leaves it a file; edited screen text stays screen text (answered on this PC).
    const kind = original && (original.text === text || original.kind === "file") ? original.kind : "edited";
    session.attach(text, kind);
    setText("");
    setOriginal(null);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-3 pt-1 pb-3">
      <p className="text-xs text-muted-foreground">Give Nyx a document to answer from. With Claude on, a file's matching passages are sent with each question, and a screen snip goes with its picture (not in Incognito).</p>
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" className="h-8 flex-1 text-xs" onClick={() => void read("file")} disabled={busy}>
          <FileText aria-hidden />
          Choose file
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-8 flex-1 text-xs" onClick={() => void read("snip")} disabled={busy}>
          <ScanText aria-hidden />
          Screen snip
        </Button>
      </div>
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
      {attached > 0 ? (
        <div className="flex items-center gap-2 rounded-md border border-border bg-secondary px-2.5 py-1.5 text-xs">
          <Paperclip aria-hidden className="size-3.5 shrink-0 text-[var(--nyx-primary-soft)]" />
          <span className="min-w-0 flex-1 truncate">Attached · {attached} passages</span>
          <button
            type="button"
            aria-label={`Remove source (${attached} passages) ×`}
            title="Remove source"
            onClick={() => session.detach()}
            className="inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <X aria-hidden className="size-3" />
          </button>
        </div>
      ) : null}
      {original ? (
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <label htmlFor="nyx-source">Preview · edit before attaching</label>
            <span className="tabular-nums">{text.length.toLocaleString()} / {ATTACH_CHARS.toLocaleString()}</span>
          </div>
          <textarea
            id="nyx-source"
            aria-label="Source text"
            value={text}
            maxLength={ATTACH_CHARS}
            onChange={(e) => setText(e.target.value)}
            className="nyx-scroll min-h-24 flex-1 resize-none rounded-md border border-border bg-background p-2.5 font-mono text-xs leading-5 outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
          />
          <Button type="button" size="sm" className="h-8" onClick={attach} disabled={!text.trim()}>
            Attach to this chat
          </Button>
        </div>
      ) : null}
    </div>
  );
}

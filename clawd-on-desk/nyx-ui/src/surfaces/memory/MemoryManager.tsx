import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Brain, Check, Download, EyeOff, Lock, Pencil, Pin, Plus, Search, Sparkles, Tag, Trash2, Upload, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { NyxBridge } from "@/lib/bridge";
import { createMemoryApi, type Category, type MemoryState, type Note, type Suggestion } from "@/lib/bridge/memory";
import { cn } from "@/lib/utils";
import { allTags, CATEGORIES, CATEGORY_LABEL, groupNotes, historyChoices, NOTE_MAX, parseTags, TAG_MAX, TAGS_MAX } from "./model";

const DEFAULT_STATE: MemoryState = { incognito: false, recall: false, historyDays: 30, noteCount: 0 };

type Data = { notes: Note[]; suggestions: Suggestion[]; state: MemoryState };
type Fields = { text: string; category: Category; tags: string[] };

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));
const asList = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const dayLabel = (days: number) => (days === 1 ? "1 day" : days + " days");
const categoryName = (category: Category) => category.charAt(0).toUpperCase() + category.slice(1);

// Electron's download handler opens the save dialog; jsdom has no object URLs, so tests skip it.
function downloadText(name: string, text: string): boolean {
  if (typeof URL.createObjectURL !== "function") return false;
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  return true;
}

function readFileText(file: File): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file"));
    reader.readAsText(file);
  });
}

function validate(text: string, tagsText: string): { fields: { text: string; tags: string[] } } | { error: string } {
  const trimmed = text.trim();
  if (!trimmed) return { error: "Write something for Nyx to remember" };
  if (trimmed.length > NOTE_MAX) return { error: "Notes are limited to " + NOTE_MAX + " characters" };
  const tags = parseTags(tagsText);
  if (tags.length > TAGS_MAX) return { error: "Use at most " + TAGS_MAX + " tags" };
  if (tags.some((tag) => tag.length > TAG_MAX)) return { error: "Tags are limited to " + TAG_MAX + " characters" };
  return { fields: { text: trimmed, tags } };
}

function NoteForm({
  initial,
  saveLabel,
  onSave,
  onCancel,
}: {
  initial: Fields;
  saveLabel: string;
  /** Resolves null when saved, or the reason it was not. */
  onSave: (fields: Fields) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial.text);
  const [category, setCategory] = useState<Category>(initial.category);
  const [tagsText, setTagsText] = useState(initial.tags.join(", "));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const errorId = useId();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const checked = validate(text, tagsText);
    if ("error" in checked) {
      setError(checked.error);
      return;
    }
    setBusy(true);
    const failure = await onSave({ ...checked.fields, category });
    setBusy(false);
    if (failure) setError(failure);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    // The window closes on Escape unless it was handled here.
    event.preventDefault();
    onCancel();
  }

  return (
    <form onSubmit={submit} onKeyDown={onKeyDown} className="flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-col gap-1.5">
        <Input
          aria-label="Memory text"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          autoFocus
          value={text}
          placeholder="Something for Nyx to remember"
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
        />
        <div className="flex items-center justify-between gap-3 text-xs">
          {error ? (
            <p id={errorId} role="alert" className="text-destructive">
              {error}
            </p>
          ) : (
            <span />
          )}
          <span className={cn("tabular-nums text-muted-foreground", text.trim().length > NOTE_MAX && "text-destructive")}>
            {text.trim().length}/{NOTE_MAX}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-[10rem_1fr] gap-3">
        <Select value={category} onValueChange={(value) => setCategory(value as Category)}>
          <SelectTrigger aria-label="Category" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CATEGORIES.map((item) => (
              <SelectItem key={item} value={item}>
                {categoryName(item)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input aria-label="Tags (comma separated)" value={tagsText} placeholder="Tags, comma separated" onChange={(event) => setTagsText(event.target.value)} />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={busy}>
          {saveLabel}
        </Button>
      </div>
    </form>
  );
}

function IconButton({ label, onClick, children, className }: { label: string; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <Button type="button" variant="ghost" size="icon-sm" aria-label={label} title={label.split(" ")[0]} onClick={onClick} className={cn("text-muted-foreground hover:text-foreground", className)}>
      {children}
    </Button>
  );
}

function NoteRow({
  note,
  editing,
  onPin,
  onEdit,
  onDelete,
  onSave,
  onCancel,
}: {
  note: Note;
  editing: boolean;
  onPin: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onSave: (fields: Fields) => Promise<string | null>;
  onCancel: () => void;
}) {
  if (editing) {
    return <NoteForm initial={{ text: note.text, category: note.category, tags: note.tags }} saveLabel="Save" onSave={onSave} onCancel={onCancel} />;
  }
  // Hover and keyboard focus reveal the actions; a pinned note keeps its pin visible.
  const reveal = "opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100";
  return (
    <div className="group flex items-start gap-3 px-4 py-2.5 hover:bg-accent/40">
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-6 break-words">{note.text}</p>
        {note.tags.length > 0 && (
          <div className="mt-0.5 flex flex-wrap gap-1.5">
            {note.tags.map((tag) => (
              <span key={tag} className="rounded-full bg-secondary px-2 py-0.5 text-[11px] leading-4 text-muted-foreground">
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        <IconButton label={"Edit " + note.text} onClick={onEdit} className={reveal}>
          <Pencil />
        </IconButton>
        <IconButton label={"Delete " + note.text} onClick={onDelete} className={reveal}>
          <Trash2 />
        </IconButton>
        <IconButton label={(note.pinned ? "Unpin " : "Pin ") + note.text} onClick={onPin} className={note.pinned ? "text-[var(--nyx-primary-soft)] hover:text-[var(--nyx-primary-soft)]" : reveal}>
          <Pin className={note.pinned ? "fill-current" : undefined} />
        </IconButton>
      </div>
    </div>
  );
}

function SettingRow({ title, description, titleId, children }: { title: string; description: string; titleId: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 px-4 py-3">
      <div className="min-w-0">
        <p id={titleId} className="text-sm font-medium">
          {title}
        </p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export default function MemoryManager({ bridge }: { bridge: NyxBridge }) {
  const api = useMemo(() => createMemoryApi(bridge), [bridge]);
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | undefined>(undefined);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Note | null>(null);
  const [clearing, setClearing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const incognitoId = useId();
  const recallId = useId();
  const clearId = useId();
  const historyId = useId();
  const fileId = useId();

  const load = useCallback(async () => {
    try {
      const [notes, suggestions, state] = await Promise.all([api.list(), api.suggestions(), api.getState()]);
      setData({ notes: asList<Note>(notes), suggestions: asList<Suggestion>(suggestions), state: { ...DEFAULT_STATE, ...(state ?? {}) } });
      setLoadError(null);
    } catch (err) {
      setLoadError(messageOf(err));
    }
  }, [api]);

  useEffect(() => {
    void load();
    return api.onChanged(() => void load());
  }, [api, load]);

  // The host answers a rejected call with its message; show it and let the next "changed" reload.
  async function act(run: () => Promise<unknown>): Promise<string | null> {
    setActionError(null);
    setNotice(null);
    try {
      await run();
      return null;
    } catch (err) {
      const message = messageOf(err);
      setActionError(message);
      return message;
    }
  }

  async function saveEdit(note: Note, fields: Fields) {
    const failure = await act(() => api.update({ id: note.id, ...fields }));
    if (!failure) setEditingId(null);
    return failure;
  }

  async function saveNew(fields: Fields) {
    const failure = await act(() => api.add(fields));
    if (!failure) setAdding(false);
    return failure;
  }

  async function changeIncognito(on: boolean) {
    setData((d) => (d ? { ...d, state: { ...d.state, incognito: on } } : d));
    if (await act(() => api.setIncognito(on))) void load();
  }

  async function changeRecall(on: boolean) {
    setData((d) => (d ? { ...d, state: { ...d.state, recall: on } } : d));
    if (await act(() => bridge.invoke("memory", "setRecall", { on }))) void load();
  }

  async function clearAll() {
    setClearing(false);
    let done = false;
    const failure = await act(async () => {
      // Everything goes in one host call (notes and saved chats, pinned too; tasks and settings stay).
      await bridge.invoke("memory", "clearAll", undefined);
      done = true;
    });
    if (done) {
      setNotice("All memory deleted");
      setEditingId(null);
      setAdding(false);
    }
    if (failure || done) void load();
  }

  async function changeHistory(days: number) {
    setData((d) => (d ? { ...d, state: { ...d.state, historyDays: days } } : d));
    if (await act(() => api.setHistoryDays(days))) void load();
  }

  async function exportNotes() {
    const notes = data?.notes.length ?? 0;
    let saved = false;
    const failure = await act(async () => {
      saved = downloadText("nyx-memory.json", await api.exportNotes());
    });
    if (!failure && saved) setNotice("Exported " + notes + (notes === 1 ? " memory" : " memories"));
  }

  async function importFile(file: File | undefined) {
    if (!file) return;
    let result: { added: number; skipped: number } | undefined;
    const failure = await act(async () => {
      result = await api.importNotes(await readFileText(file));
    });
    if (!failure && result) setNotice("Added " + result.added + ", skipped " + result.skipped);
  }

  if (loadError) {
    return (
      <section aria-label="Memory" className="flex flex-col items-start gap-3">
        <div role="alert" className="w-full rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {loadError}
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          Try again
        </Button>
      </section>
    );
  }
  if (!data) {
    return (
      <div role="status" aria-live="polite" className="py-10 text-center text-sm text-muted-foreground">
        Loading memory...
      </div>
    );
  }

  const { notes, suggestions, state } = data;
  const groups = groupNotes(notes, { query, tag });
  const tags = allTags(notes);
  const filtering = query.trim() !== "" || tag !== undefined;

  return (
    <section aria-label="Memory" className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search memories" placeholder="Search memories" value={query} onChange={(event) => setQuery(event.target.value)} className="pl-9" />
        </div>
        <Button
          type="button"
          aria-label="Add memory"
          onClick={() => {
            setAdding(true);
            setEditingId(null);
          }}
          disabled={adding}
        >
          <Plus /> Add
        </Button>
      </div>

      {tags.length > 0 && (
        <div className="-mt-2 flex flex-wrap items-center gap-1.5">
          <Tag aria-hidden className="mr-0.5 size-3.5 text-muted-foreground" />
          {tags.map((name) => (
            <button
              key={name}
              type="button"
              aria-label={"Show notes tagged " + name}
              aria-pressed={tag === name}
              onClick={() => setTag(tag === name ? undefined : name)}
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-xs transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                tag === name ? "border-transparent bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {name}
            </button>
          ))}
        </div>
      )}

      {actionError && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive" role="alert">
          <span>{actionError}</span>
          <button type="button" aria-label="Dismiss message" onClick={() => setActionError(null)} className="rounded-sm opacity-70 hover:opacity-100">
            <X className="size-4" />
          </button>
        </div>
      )}
      <p role="status" aria-live="polite" className={cn("-my-2 text-sm text-muted-foreground", !notice && "sr-only")}>
        {notice}
      </p>

      {suggestions.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-[var(--nyx-primary-soft)]/40 bg-[var(--nyx-primary-soft)]/10">
          <div className="flex items-center gap-2 px-4 pt-3 text-sm font-medium">
            <Sparkles aria-hidden className="size-4 text-[var(--nyx-primary-soft)]" />
            Nyx noticed
          </div>
          <p className="px-4 pb-1 text-xs text-muted-foreground">Nothing is saved until you say so.</p>
          <ul>
            {suggestions.map((suggestion) => (
              <li key={suggestion.id} className="flex items-center gap-3 px-4 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm break-words">{suggestion.text}</p>
                  <Badge variant="outline" className="mt-1 text-[11px] text-muted-foreground">
                    {categoryName(suggestion.category)}
                  </Badge>
                </div>
                <Button type="button" size="sm" onClick={() => void act(() => api.acceptSuggestion(suggestion.id))}>
                  <Check /> Remember
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => void act(() => api.dismissSuggestion(suggestion.id))}>
                  Dismiss
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {adding && (
        <div className="overflow-hidden rounded-xl border bg-card">
          <NoteForm initial={{ text: "", category: "general", tags: [] }} saveLabel="Save" onSave={saveNew} onCancel={() => setAdding(false)} />
        </div>
      )}

      {notes.length === 0 && !adding ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center">
          <div className="grid size-11 place-items-center rounded-full bg-secondary text-muted-foreground">
            <Brain aria-hidden className="size-5" />
          </div>
          <p className="text-sm font-medium">Nothing remembered yet</p>
          <p className="max-w-xs text-sm text-muted-foreground">Ask Nyx to remember something, or add a memory yourself.</p>
        </div>
      ) : groups.length === 0 && filtering ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No memories match your search.</p>
      ) : (
        groups.map((group) => (
          <div key={group.category} className="flex flex-col gap-2">
            <h3 className="px-1 text-xs font-semibold tracking-wider text-muted-foreground">{CATEGORY_LABEL[group.category]}</h3>
            <div className="divide-y overflow-hidden rounded-xl border bg-card">
              {group.notes.map((note) => (
                <NoteRow
                  key={note.id}
                  note={note}
                  editing={editingId === note.id}
                  onPin={() => void act(() => api.update({ id: note.id, pinned: !note.pinned }))}
                  onEdit={() => {
                    setEditingId(note.id);
                    setAdding(false);
                  }}
                  onDelete={() => setDeleting(note)}
                  onSave={(fields) => saveEdit(note, fields)}
                  onCancel={() => setEditingId(null)}
                />
              ))}
            </div>
          </div>
        ))
      )}

      <div className="flex flex-col gap-2">
        <h3 className="px-1 text-xs font-semibold tracking-wider text-muted-foreground">PRIVACY AND HISTORY</h3>
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          <SettingRow title="Incognito" titleId={incognitoId} description="While on, Nyx keeps no chat history and suggests no new memories.">
            <Switch aria-labelledby={incognitoId} checked={state.incognito} onCheckedChange={(on) => void changeIncognito(on)} />
          </SettingRow>
          <SettingRow title="Recall recent chats" titleId={recallId} description="A new chat starts knowing how your last one ended.">
            <Switch aria-labelledby={recallId} checked={state.recall} onCheckedChange={(on) => void changeRecall(on)} />
          </SettingRow>
          <SettingRow title="Keep chat history for" titleId={historyId} description="Older conversations are deleted from this computer.">
            <Select value={String(state.historyDays)} onValueChange={(value) => void changeHistory(Number(value))}>
              <SelectTrigger aria-label="Keep chat history for" className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {historyChoices(state.historyDays).map((days) => (
                  <SelectItem key={days} value={String(days)}>
                    {dayLabel(days)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingRow>
          <SettingRow title="Your memory file" titleId={fileId} description="Export saves your memories as a file. Import adds the ones you do not have yet.">
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => void exportNotes()}>
                <Download /> Export
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
                <Upload /> Import
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept="application/json,.json"
                aria-label="Import memory file"
                className="sr-only"
                tabIndex={-1}
                onChange={(event) => {
                  void importFile(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </div>
          </SettingRow>
          <SettingRow title="Delete all memory" titleId={clearId} description="Removes every memory and saved chat from this computer.">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Delete all memory"
              onClick={() => setClearing(true)}
              className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 /> Delete all
            </Button>
          </SettingRow>
        </div>
      </div>

      <p className="flex items-center justify-center gap-1.5 pb-1 text-xs text-muted-foreground">
        {state.incognito ? <EyeOff aria-hidden className="size-3.5" /> : <Lock aria-hidden className="size-3.5" />}
        Stored locally on this computer
      </p>

      <Dialog open={clearing} onOpenChange={setClearing}>
        <DialogContent className="sm:max-w-sm" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Delete all memory?</DialogTitle>
            <DialogDescription>
              This permanently deletes {notes.length === 1 ? "your 1 memory" : "your " + notes.length + " memories"} and every saved chat on this computer, pinned ones included. Tasks and settings are kept. This can't be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setClearing(false)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={() => void clearAll()}>
              Delete all
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleting !== null} onOpenChange={(open) => { if (!open) setDeleting(null); }}>
        <DialogContent className="sm:max-w-sm" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Delete this memory?</DialogTitle>
            <DialogDescription className="break-words">{deleting?.text}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                const target = deleting;
                setDeleting(null);
                if (target) void act(() => api.remove(target.id));
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

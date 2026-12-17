import type { DropFile, DropKind } from "@/lib/bridge/pets";

/** The contract C14 action union (chat.startWithDocument). */
export type DocAction = "summarize" | "extract" | "ask" | "risks" | "rewrite" | "translate";

const MAX_MB = 10;

// Documents differ by extension; a spreadsheet is analysed in code and the model
// only narrates it, and an image yields OCR text only (no image understanding).
const DOCUMENT_ACTIONS: ReadonlyMap<string, readonly DocAction[]> = new Map([
  [".pdf", ["summarize", "extract", "ask", "risks"]],
  [".docx", ["summarize", "extract", "ask", "risks", "rewrite"]],
  [".txt", ["summarize", "extract", "ask", "rewrite", "translate"]],
  [".md", ["summarize", "extract", "ask", "rewrite", "translate"]],
]);
const SPREADSHEET_ACTIONS: readonly DocAction[] = ["summarize", "extract", "ask"];
const IMAGE_ACTIONS: readonly DocAction[] = ["extract", "ask", "translate"];

/** `ext` is the host's lower-case extension with its dot (".pdf"). */
export function actionsFor(kind: DropKind, ext: string): DocAction[] {
  if (kind === "document") return [...(DOCUMENT_ACTIONS.get(ext.toLowerCase()) ?? [])];
  if (kind === "spreadsheet") return [...SPREADSHEET_ACTIONS];
  if (kind === "image") return [...IMAGE_ACTIONS];
  return [];
}

export function actionLabel(action: DocAction, kind: DropKind): string {
  switch (action) {
    case "summarize":
      return "Summarize";
    case "extract":
      return kind === "image" ? "Extract text" : kind === "spreadsheet" ? "Key figures" : "Key points";
    case "ask":
      return "Ask about it";
    case "risks":
      return "Identify risks";
    case "rewrite":
      return "Rewrite";
    case "translate":
      return "Translate";
  }
}

export type SkipReason = "too-large" | "unsupported" | "different-type";

export type Skipped = { file: DropFile; reason: SkipReason };

export type DropPlan =
  | { status: "ready"; primary: DropFile; targets: DropFile[]; actions: DocAction[]; skipped: Skipped[] }
  | { status: "too-large" | "unsupported"; first: DropFile }
  | { status: "empty" };

/**
 * The actions come from the first file Nyx can read and apply to every file of
 * that kind; the others are skipped. With nothing readable the card says why.
 */
export function planDrop(files: DropFile[]): DropPlan {
  const first = files[0];
  if (!first) return { status: "empty" };
  const readable = files.filter((f) => f.kind !== "unsupported" && !f.tooLarge);
  const primary = readable[0];
  if (!primary) {
    const oversize = files.find((f) => f.kind !== "unsupported" && f.tooLarge);
    return oversize ? { status: "too-large", first: oversize } : { status: "unsupported", first };
  }
  const targets = readable.filter((f) => f.kind === primary.kind);
  const skipped = files.flatMap((file): Skipped[] => {
    if (targets.includes(file)) return [];
    const reason: SkipReason = file.kind === "unsupported" ? "unsupported" : file.tooLarge ? "too-large" : "different-type";
    return [{ file, reason }];
  });
  return { status: "ready", primary, targets, actions: actionsFor(primary.kind, primary.ext), skipped };
}

export const TOO_LARGE_MESSAGE = `Nyx reads files under ${MAX_MB} MB`;

export function skipReasonText(reason: SkipReason): string {
  if (reason === "too-large") return `over ${MAX_MB} MB`;
  if (reason === "unsupported") return "not supported";
  return "different file type";
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const TYPE_NAMES: ReadonlyMap<string, string> = new Map([
  [".pdf", "PDF document"],
  [".docx", "Word document"],
  [".txt", "Text file"],
  [".md", "Markdown file"],
  [".xlsx", "Excel workbook"],
  [".csv", "CSV table"],
  [".png", "PNG image"],
  [".jpg", "JPEG image"],
  [".jpeg", "JPEG image"],
  [".bmp", "Bitmap image"],
]);

export function typeName(file: DropFile): string {
  return TYPE_NAMES.get(file.ext.toLowerCase()) ?? "Unsupported file";
}

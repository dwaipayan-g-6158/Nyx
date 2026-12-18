import type { ElementType } from "react";

// Hebrew, Arabic and their presentation forms: whisper runs with --language auto, so these can reach the draft.
const RTL_SCRIPT = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

// The live dictation draft is one growing line and its newest words are the ones that matter. A plain `truncate`
// cuts the end of an overflowing line, which hides exactly those words. Right-to-left direction moves the clip to
// the start (the ellipsis sits on the left), text-left keeps a short line where it was, and the <bdi> keeps the
// words themselves in their own order. A right-to-left language ends on the left, so its line clips the other way.
export function DraftLine({ as: Tag = "span", className = "", children }: { as?: ElementType; className?: string; children: string }) {
  const direction = RTL_SCRIPT.test(children) ? "[direction:ltr]" : "[direction:rtl]";
  return (
    <Tag data-draft-tail="" className={"truncate text-left " + direction + " " + className}>
      <bdi>{children}</bdi>
    </Tag>
  );
}

import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import type { Root } from "hast";
import { Check, Copy } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { jsx, jsxs } from "react/jsx-runtime";
import { useChatStrings } from "./strings";

// Plain text first; the highlighted tree replaces it once the grammar chunk has
// loaded. The <pre> box is the same either way, so nothing jumps.
export function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const S = useChatStrings();
  const [tree, setTree] = useState<Root | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    if (!lang) { setTree(null); return; }
    import("@/lib/chat/highlight").then(
      (m) => { if (live) setTree(m.highlight(lang, code)); },
      () => {},
    );
    return () => { live = false; };
  }, [lang, code]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  const copy = () => {
    navigator.clipboard?.writeText(code).then(() => setCopied(true), () => {});
  };

  return (
    <div className="nyx-code group/code">
      <div className="nyx-code-bar">
        <span>{lang || S.code}</span>
        <button type="button" className="nyx-code-copy" onClick={copy} aria-label={S.copyCode} title={S.copyCode}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span>{copied ? S.copied : S.copy}</span>
        </button>
      </div>
      <pre>
        <code className={"hljs" + (lang ? " language-" + lang : "")}>
          {tree ? toJsxRuntime(tree, { Fragment, jsx, jsxs }) : code}
        </code>
      </pre>
    </div>
  );
}

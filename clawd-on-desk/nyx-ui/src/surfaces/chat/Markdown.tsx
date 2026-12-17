import type { Element, ElementContent } from "hast";
import { memo, type ComponentProps, type MouseEvent } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { CodeBlock } from "./CodeBlock";

// Model output is untrusted: raw HTML is skipped (no rehype-raw), images render
// nothing, links never navigate, and react-markdown's default urlTransform
// already empties javascript: and other unsafe URLs.
function InertLink({ href, children }: ComponentProps<"a">) {
  const block = (e: MouseEvent) => e.preventDefault();
  return (
    <a href={href || undefined} title={href || undefined} onClick={block} onAuxClick={block}>
      {children}
    </a>
  );
}

function text(nodes: ElementContent[]): string {
  return nodes.map((n) => (n.type === "text" ? n.value : n.type === "element" ? text(n.children) : "")).join("");
}

// react-markdown 10 has no "inline" flag on code: fenced code is the only code
// inside a <pre>, so the block is rendered from <pre> and inline code stays <code>.
function Pre({ node }: ComponentProps<"pre"> & { node?: Element }) {
  const code = node?.children.find((c): c is Element => c.type === "element" && c.tagName === "code");
  const classes = code?.properties?.className;
  const list = Array.isArray(classes) ? classes.map(String) : [];
  const lang = list.find((c) => c.startsWith("language-"))?.slice(9) ?? "";
  return <CodeBlock lang={lang} code={(code ? text(code.children) : "").replace(/\n$/, "")} />;
}

function Table({ children }: ComponentProps<"table">) {
  return (
    <div className="nyx-table">
      <table>{children}</table>
    </div>
  );
}

const COMPONENTS: Components = { a: InertLink, img: () => null, pre: Pre, table: Table };
const PLUGINS = [remarkGfm];

export const Markdown = memo(function Markdown({ text: source }: { text: string }) {
  return (
    <div className="nyx-md">
      <ReactMarkdown remarkPlugins={PLUGINS} skipHtml components={COMPONENTS}>
        {source}
      </ReactMarkdown>
    </div>
  );
});

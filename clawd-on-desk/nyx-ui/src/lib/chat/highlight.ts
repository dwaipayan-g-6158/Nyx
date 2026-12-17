// Syntax highlighting for fenced code in chat replies. Loaded on demand with
// import("@/lib/chat/highlight") so the grammars stay out of the chat chunk and
// idle memory stays flat. Only these 14 grammars; never lowlight's `common` set.
import type { Root } from "hast";
import { createLowlight } from "lowlight";
import bash from "highlight.js/lib/languages/bash";
import csharp from "highlight.js/lib/languages/csharp";
import css from "highlight.js/lib/languages/css";
import diff from "highlight.js/lib/languages/diff";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdown from "highlight.js/lib/languages/markdown";
import powershell from "highlight.js/lib/languages/powershell";
import python from "highlight.js/lib/languages/python";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";

const GRAMMARS = { bash, csharp, css, diff, java, javascript, json, markdown, powershell, python, sql, typescript, xml, yaml };
export const LANGUAGES: readonly string[] = Object.keys(GRAMMARS);

const lowlight = createLowlight(GRAMMARS);

/** The highlighted tree, or null for an unknown language (the caller keeps plain text). */
export function highlight(lang: string, code: string): Root | null {
  const name = (lang || "").trim().toLowerCase();
  if (!name || !lowlight.registered(name)) return null;
  try {
    return lowlight.highlight(name, code);
  } catch {
    return null;
  }
}

import type { PaletteAction } from "./types";

const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function readAction(value: unknown): PaletteAction | null {
  if (!isObject(value) || !isText(value.id) || !isText(value.title)) return null;
  const invoke = value.invoke;
  if (!isObject(invoke) || !isText(invoke.domain) || !isText(invoke.method)) return null;
  const input = isObject(value.input) && isText(value.input.placeholder) ? { placeholder: value.input.placeholder } : undefined;
  return {
    id: value.id,
    title: value.title,
    section: isText(value.section) ? value.section : "Actions",
    keywords: Array.isArray(value.keywords) ? value.keywords.filter(isText) : [],
    invoke: { domain: invoke.domain, method: invoke.method, ...(invoke.payload === undefined ? {} : { payload: invoke.payload }) },
    ...(input ? { input } : {}),
  };
}

/**
 * The actions from every module, ordered by section and then title. `mods` is a list of modules or the
 * object `import.meta.glob` returns. A duplicate id (the first wins) or an entry that cannot be run is
 * dropped with a warning, so one team's typo does not take the palette down.
 */
export function collectActions(mods: unknown): PaletteAction[] {
  const list = Array.isArray(mods) ? mods : isObject(mods) ? Object.values(mods) : [];
  const seen = new Set<string>();
  const out: PaletteAction[] = [];
  for (const mod of list) {
    const entries = isObject(mod) ? mod.default : undefined;
    if (!Array.isArray(entries)) {
      console.warn("Nyx palette: a module in actions/ does not export a list of actions by default");
      continue;
    }
    for (const entry of entries) {
      const action = readAction(entry);
      if (!action) {
        console.warn("Nyx palette: dropped an action without an id, a title or invoke.domain and invoke.method");
        continue;
      }
      if (seen.has(action.id)) {
        console.warn("Nyx palette: dropped a second action with the id " + action.id);
        continue;
      }
      seen.add(action.id);
      out.push(action);
    }
  }
  return out.sort((a, b) => a.section.localeCompare(b.section) || a.title.localeCompare(b.title));
}

export const allActions: PaletteAction[] = collectActions(import.meta.glob("./actions/*.ts", { eager: true }));

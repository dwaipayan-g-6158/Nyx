// Test helper: a StorePort over the host's real pure store operations.
import { createRequire } from "node:module";
import { vi } from "vitest";
import type { StoreDoc, StoreOp } from "./types";

const require = createRequire(import.meta.url);
const ops = require("../../../../src/nyx-store-ops.js") as {
  emptyDoc(): StoreDoc;
  applyOps(doc: StoreDoc, ops: StoreOp[], o?: { now?: () => number; newId?: () => string }): StoreDoc;
  validateDoc(doc: StoreDoc): StoreDoc;
};

export function createFakeStore(init?: (doc: StoreDoc) => void) {
  let t = 1_800_000_000_000;
  let n = 0;
  const now = () => ++t;
  const doc = ops.emptyDoc();
  init?.(doc);
  const state = { doc: ops.validateDoc(doc) };
  const clone = (d: StoreDoc) => JSON.parse(JSON.stringify(d)) as StoreDoc;
  return {
    get doc() { return state.doc; },
    now,
    read: vi.fn(async () => clone(state.doc)),
    patch: vi.fn(async (list: StoreOp[]) => {
      state.doc = ops.validateDoc(ops.applyOps(state.doc, list, { now, newId: () => "s" + ++n }));
      return clone(state.doc);
    }),
  };
}

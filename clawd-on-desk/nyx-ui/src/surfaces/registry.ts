import type { ComponentType } from "react";
import type { NyxBridge } from "@/lib/bridge";

// Convention-based surface registry (contract C4): every directory
// src/surfaces/<id>/ with an index.tsx default-exporting a React component
// taking { bridge } is the surface <id>. Vite code-splits each into its own chunk.
export type SurfaceProps = { bridge: NyxBridge };
export type SurfaceModule = { default: ComponentType<SurfaceProps> };

const modules = import.meta.glob<SurfaceModule>("./*/index.tsx");

export function surfaceIdFromPath(path: string): string | null {
  const match = /^\.\/([a-z][a-z0-9-]*)\/index\.tsx$/.exec(path);
  return match ? match[1] : null;
}

export const SURFACE_REGISTRY: Record<string, () => Promise<SurfaceModule>> = Object.fromEntries(
  Object.entries(modules).flatMap(([path, load]) => {
    const id = surfaceIdFromPath(path);
    return id ? [[id, load] as const] : [];
  }),
);

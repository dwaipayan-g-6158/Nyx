// Typed wrappers for the host's "pets" domain (src/nyx-ui-pets.js, plan B Tasks 5 and 9).
import type { NyxBridge } from "@/lib/bridge";

type Invoker = Pick<NyxBridge, "invoke">;

export type DropKind = "document" | "spreadsheet" | "image" | "unsupported";

/** One dropped file as src/nyx-drop-router.js classifies it. `ext` is lower-case with its dot (".pdf"). */
export type DropFile = {
  path: string;
  name: string;
  ext: string;
  kind: DropKind;
  sizeBytes: number;
  tooLarge: boolean;
};

export type GalleryPet = {
  slug: string;
  displayName: string;
  kind: string;
  submittedBy: string;
  zipUrl: string;
  spritesheetUrl: string | null;
  atlasVersion: 1 | 2;
};

/** One pet on this PC, as the host lists it. `id` is what setThemeSelection takes. */
export type InstalledPet = { id: string; name: string; builtin: boolean };

export type GalleryQuery = { query?: string; offset?: number; limit?: number; refresh?: boolean };

export type GalleryPage = {
  generatedAt: string;
  total: number;
  offset: number;
  limit: number;
  pets: GalleryPet[];
};

export type InstallResult = { status: "ok" | "cancel" | "error"; themeId?: string; message?: string };

/** The files of the last pet drop. The host hands them over once: a second call answers []. */
export async function getDrop(bridge: Invoker): Promise<DropFile[]> {
  const files = await bridge.invoke("pets", "getDrop");
  return Array.isArray(files) ? (files as DropFile[]) : [];
}

/** Every pet installed on this PC (the bundled ones and the ones from the gallery). */
export async function listInstalledPets(bridge: Invoker): Promise<InstalledPet[]> {
  const list = await bridge.invoke("pets", "listInstalled");
  return Array.isArray(list) ? (list as InstalledPet[]) : [];
}

export function galleryList(bridge: Invoker, query: GalleryQuery = {}): Promise<GalleryPage> {
  return bridge.invoke("pets", "galleryList", query) as Promise<GalleryPage>;
}

/** The whole spritesheet as a data URL; call it for one pet at a time, on request. */
export function galleryPreview(bridge: Invoker, slug: string): Promise<{ dataUrl: string }> {
  return bridge.invoke("pets", "galleryPreview", { slug }) as Promise<{ dataUrl: string }>;
}

export function galleryInstall(bridge: Invoker, slug: string): Promise<InstallResult> {
  return bridge.invoke("pets", "galleryInstall", { slug }) as Promise<InstallResult>;
}

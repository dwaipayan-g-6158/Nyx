// Puts the surface id on <html> before React renders. A surface that needs a see-through window styles itself from
// html[data-nyx-surface="..."] in the entry stylesheet, so the page is clear from the first frame instead of after the
// surface's own chunk has loaded.
const SURFACE_ID = /^[a-z][a-z0-9-]*$/;

export function markSurface(search: string, root: HTMLElement): void {
  const id = new URLSearchParams(search).get("surface") ?? "";
  if (SURFACE_ID.test(id)) root.setAttribute("data-nyx-surface", id);
}

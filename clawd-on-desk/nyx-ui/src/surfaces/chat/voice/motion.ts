/** True when the owner asked for reduced motion (Nyx setting or the OS). */
export function prefersReducedMotion(): boolean {
  if (document.documentElement.getAttribute("data-motion") === "reduce") return true;
  try {
    return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

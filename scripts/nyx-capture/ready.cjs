"use strict";

// One readiness check for a nyx-ui surface window, shared by the capture harness
// and the surface smoke. No dependencies: clawd-on-desk's npm test loads it
// without scripts/nyx-capture/node_modules.
//   const probe = await page.evaluate(PROBE_EXPRESSION);
//   const { ok, reason } = isSurfaceRendered(probe, "hello");

// Evaluated inside the page (main world). The marker is the first [data-nyx-surface]
// element, which the nyx-ui shell renders around every loaded surface.
const PROBE_EXPRESSION = `(() => {
  const marker = document.querySelector("[data-nyx-surface]");
  const body = document.body;
  return {
    url: String(location.href),
    bridgeSurface: window.nyx && typeof window.nyx.surface === "string" ? window.nyx.surface : null,
    markerSurface: marker ? marker.getAttribute("data-nyx-surface") : null,
    markerChildren: marker ? marker.childElementCount : 0,
    text: body && typeof body.innerText === "string" ? body.innerText.slice(0, 500) : "",
  };
})()`;

// The packaged or dev bundle, not the data: page the host shows when ui-dist is missing.
const BUNDLE_URL = /^file:\/\/\/.+\/ui-dist\/host\.html(\?|#|$)/;

function isSurfaceRendered(probe, expected) {
  if (!probe || typeof probe !== "object") return { ok: false, reason: "no probe result" };
  const url = typeof probe.url === "string" ? probe.url : "";
  if (!BUNDLE_URL.test(url)) {
    return { ok: false, reason: "not the packaged bundle: " + (url.slice(0, 80) || "no url") };
  }
  if (typeof probe.markerSurface !== "string") return { ok: false, reason: "surface " + expected + " did not mount" };
  if (!(probe.markerChildren > 0)) return { ok: false, reason: "surface " + expected + " mounted but is empty" };
  if (typeof probe.bridgeSurface !== "string") return { ok: false, reason: "preload bridge window.nyx is missing" };
  if (probe.markerSurface !== expected) {
    return { ok: false, reason: "expected surface " + expected + " but " + probe.markerSurface + " is mounted" };
  }
  if (probe.bridgeSurface !== expected) {
    return { ok: false, reason: "preload bridge reports surface " + probe.bridgeSurface + ", expected " + expected };
  }
  return { ok: true, reason: "" };
}

module.exports = { PROBE_EXPRESSION, isSurfaceRendered };

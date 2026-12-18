"use strict";

// Overlay page for the screen snip: shows the frozen frame, dims it, and lets
// the owner drag a rectangle. The rectangle is sent in CSS pixels (points)
// relative to this display. Escape or right-click cancels.

(function () {
  const MIN = 8;
  const frame = document.getElementById("frame");
  const box = document.getElementById("box");
  const size = document.getElementById("size");
  const crossX = document.getElementById("cross-x");
  const crossY = document.getElementById("cross-y");
  let start = null;
  let done = false;

  window.snipAPI.onFrame((payload) => {
    if (payload && typeof payload.dataUrl === "string" && payload.dataUrl.startsWith("data:image/")) frame.src = payload.dataUrl;
  });

  function rectFrom(a, b) {
    return {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      width: Math.abs(b.x - a.x),
      height: Math.abs(b.y - a.y),
    };
  }

  function point(e) {
    return {
      x: Math.max(0, Math.min(window.innerWidth, e.clientX)),
      y: Math.max(0, Math.min(window.innerHeight, e.clientY)),
    };
  }

  function moveCross(p) {
    crossX.style.display = "block";
    crossY.style.display = "block";
    crossX.style.top = p.y + "px";
    crossY.style.left = p.x + "px";
  }

  function draw(rect) {
    box.style.display = "block";
    box.style.left = rect.x + "px";
    box.style.top = rect.y + "px";
    box.style.width = rect.width + "px";
    box.style.height = rect.height + "px";
    size.style.display = "block";
    size.textContent = Math.round(rect.width) + " x " + Math.round(rect.height);
    const below = rect.y + rect.height + 24 < window.innerHeight;
    size.style.left = rect.x + "px";
    size.style.top = (below ? rect.y + rect.height + 6 : Math.max(0, rect.y - 24)) + "px";
  }

  function reset() {
    start = null;
    document.body.classList.remove("dragging");
    box.style.display = "none";
    size.style.display = "none";
  }

  function cancel() {
    if (done) return;
    done = true;
    window.snipAPI.cancel();
  }

  document.addEventListener("mousedown", (e) => {
    if (done) return;
    if (e.button === 2) { cancel(); return; }
    if (e.button !== 0) return;
    start = point(e);
    document.body.classList.add("dragging");
    draw({ x: start.x, y: start.y, width: 0, height: 0 });
  });

  document.addEventListener("mousemove", (e) => {
    if (done) return;
    const p = point(e);
    if (!start) { moveCross(p); return; }
    draw(rectFrom(start, p));
  });

  document.addEventListener("mouseup", (e) => {
    if (done || !start || e.button !== 0) return;
    const rect = rectFrom(start, point(e));
    if (rect.width < MIN || rect.height < MIN) { reset(); return; }
    done = true;
    window.snipAPI.select(rect);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); cancel(); }
  });

  document.addEventListener("contextmenu", (e) => { e.preventDefault(); cancel(); });
})();

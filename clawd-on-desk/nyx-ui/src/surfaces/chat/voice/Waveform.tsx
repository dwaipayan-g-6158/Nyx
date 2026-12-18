import { useEffect, useRef, useState } from "react";
import { analyserLevel } from "./useVoice";
import { prefersReducedMotion } from "./motion";

const BARS = 48;
const GAP = 2;
const MIN_BAR = 3;

// Bars from the analyser's time-domain data, drawn from requestAnimationFrame
// only while active and visible. Reduced motion gets a plain level meter.
export function Waveform({ analyser, active, label = "Voice level", className = "h-9 w-full" }: { analyser: AnalyserNode | null; active: boolean; label?: string; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [reduced] = useState(prefersReducedMotion);
  const [level, setLevel] = useState(0);
  const [visible, setVisible] = useState(() => !document.hidden);

  useEffect(() => {
    const on = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);

  // Reduced motion: a meter refreshed ten times a second, no animation frames.
  useEffect(() => {
    if (!reduced || !active || !visible || !analyser) { setLevel(0); return; }
    const id = setInterval(() => setLevel(analyserLevel(analyser)), 100);
    return () => clearInterval(id);
  }, [reduced, active, visible, analyser]);

  useEffect(() => {
    const el = canvas.current;
    if (reduced || !el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const css = getComputedStyle(el);
    const color = css.getPropertyValue("--nyx-primary").trim() || "#8B5CF6";
    const idle = css.getPropertyValue("--nyx-border").trim() || "#2A3247";
    const dpr = window.devicePixelRatio || 1;
    const w = el.clientWidth || 240;
    const h = el.clientHeight || 40;
    el.width = Math.round(w * dpr);
    el.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // A narrow canvas (the voice row) gets fewer bars instead of bars too thin to draw.
    const bars = Math.max(1, Math.min(BARS, Math.floor((w + GAP) / (MIN_BAR + GAP))));
    const bar = (w - GAP * (bars - 1)) / bars;
    const data = new Uint8Array(analyser?.fftSize || 256);

    const draw = (amps: number[], fill: string) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = fill;
      amps.forEach((a, i) => {
        const bh = Math.max(3, a * h);
        ctx.fillRect(i * (bar + GAP), (h - bh) / 2, bar, bh);
      });
    };
    const flat = () => draw(Array(bars).fill(0), idle);

    if (!active || !visible || !analyser) { flat(); return; }
    let frame = 0;
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      const step = Math.floor(data.length / bars) || 1;
      const amps: number[] = [];
      for (let i = 0; i < bars; i++) {
        let peak = 0;
        for (let j = i * step; j < (i + 1) * step && j < data.length; j++) peak = Math.max(peak, Math.abs(data[j] - 128) / 128);
        amps.push(Math.min(1, peak * 1.3));
      }
      draw(amps, color);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [reduced, active, visible, analyser]);

  if (reduced) {
    const pct = Math.round(level * 100);
    return (
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 w-full overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-[var(--nyx-primary)]" style={{ width: pct + "%" }} />
      </div>
    );
  }
  return <canvas ref={canvas} aria-hidden className={className} />;
}

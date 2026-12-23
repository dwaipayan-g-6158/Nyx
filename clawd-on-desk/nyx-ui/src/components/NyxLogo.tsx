import { FULL, LITE, RED, WHITE } from "./nyx-logo-art.generated";

export type NyxLogoState = "still" | "idle" | "thinking";

/**
 * The Nyx logo (scripts/nyx-logo-art.cjs draws the same shapes for every icon file).
 * state: "still" does not move, "idle" blinks and glances now and then, "thinking" scans.
 * The animation is nyx-logo.css; it stops under data-motion="reduce" and prefers-reduced-motion.
 * Small instances use the drawing made for the 16 px grid.
 */
export function NyxLogo({ size, className = "", state = "still" }: { size?: number; className?: string; state?: NyxLogoState }) {
  const shape = size !== undefined && size <= 32 ? LITE : FULL;
  const sizeProps = size === undefined ? {} : { width: size, height: size };
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false" className={"nx-root shrink-0 " + className} data-state={state} {...sizeProps}>
      <path d={shape.body} fill={RED} />
      <g className="nx-eyes" fill={WHITE}>
        {shape.eyes.map((e) => (
          <rect key={e.x} className="nx-eye" x={e.x} y={e.y} width={e.w} height={e.h} rx={e.rx} ry={e.ry} />
        ))}
      </g>
    </svg>
  );
}

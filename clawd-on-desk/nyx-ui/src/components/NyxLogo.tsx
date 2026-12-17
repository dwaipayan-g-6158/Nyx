import { useId } from "react";
import { EAR_L, EAR_R, EYE_L, EYE_R, GRAD, SQUIRCLE, type Stop } from "./nyx-logo-art.generated";

export type NyxLogoState = "still" | "idle" | "thinking";

const stops = (list: Stop[]) =>
  list.map(([offset, color, opacity], i) => <stop key={i} offset={offset} stopColor={color} stopOpacity={opacity} />);

/**
 * The Nyx logo (scripts/nyx-logo-art.cjs draws the same tile for every icon file).
 * state: "still" does not move, "idle" blinks and twitches now and then, "thinking" scans.
 * The animation is nyx-logo.css; it stops under data-motion="reduce" and prefers-reduced-motion.
 * Small instances skip the blur filters, which only cost time at that size.
 */
export function NyxLogo({ size, className = "", state = "still" }: { size?: number; className?: string; state?: NyxLogoState }) {
  const p = "nx" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const lite = size !== undefined && size <= 32;
  const sizeProps = size === undefined ? {} : { width: size, height: size };
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false" className={"nx-root shrink-0 " + className} data-state={state} {...sizeProps}>
      <defs>
        <clipPath id={p + "c"}>
          <path d={SQUIRCLE} />
        </clipPath>
        <linearGradient id={p + "bg"} x1="0" y1="0" x2="0" y2="1">{stops(GRAD.bg)}</linearGradient>
        <linearGradient id={p + "gl"} x1="0" y1="0" x2="0" y2="1">{stops(GRAD.gloss)}</linearGradient>
        <linearGradient id={p + "rm"} x1="0" y1="0" x2="0" y2="1">{stops(GRAD.rim)}</linearGradient>
        <radialGradient id={p + "s"} cx=".36" cy=".3" r=".82">{stops(GRAD.sphere)}</radialGradient>
        <linearGradient id={p + "e"} gradientUnits="userSpaceOnUse" x1="0" y1="12" x2="0" y2="46">{stops(GRAD.ear)}</linearGradient>
        <linearGradient id={p + "h"} x1="0" y1="0" x2="0" y2="1">{stops(GRAD.shine)}</linearGradient>
        {lite ? null : (
          <>
            <filter id={p + "b"} x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="2.6" />
            </filter>
            <filter id={p + "d"} x="-25%" y="-25%" width="150%" height="165%">
              <feDropShadow dx="0" dy="2.4" stdDeviation="2.6" floodColor="#000" floodOpacity=".3" />
            </filter>
          </>
        )}
      </defs>
      <g clipPath={`url(#${p}c)`}>
        <rect width="100" height="100" fill={`url(#${p}bg)`} />
        <rect width="100" height="58" fill={`url(#${p}gl)`} />
        <g transform={lite ? "translate(5.5 5.5) scale(.89)" : "translate(11 11) scale(.78)"} filter={lite ? undefined : `url(#${p}d)`}>
          <g stroke={`url(#${p}e)`} strokeWidth="6" strokeLinejoin="round" fill={`url(#${p}e)`}>
            <path className="nx-ear nx-ear-l" d={EAR_L} />
            <path className="nx-ear nx-ear-r" d={EAR_R} />
          </g>
          <circle className="nx-orb" cx="50" cy="57" r="34" fill={`url(#${p}s)`} />
          <ellipse cx="38" cy="40" rx="15" ry="8" transform="rotate(-28 38 40)" fill={`url(#${p}h)`} />
          {lite ? null : (
            <g className="nx-glow" fill="#22D3EE" opacity=".85" filter={`url(#${p}b)`}>
              <rect className="nx-eye" x="35" y="48" width="10" height="18" rx="5" />
              <rect className="nx-eye" x="55" y="48" width="10" height="18" rx="5" />
            </g>
          )}
          <rect className="nx-eye" x={EYE_L.x} y={EYE_L.y} width="8" height="16" rx="4" fill="#fff" />
          <rect className="nx-eye" x={EYE_R.x} y={EYE_R.y} width="8" height="16" rx="4" fill="#fff" />
        </g>
        <path d={SQUIRCLE} fill="none" stroke={`url(#${p}rm)`} strokeWidth="2.4" />
      </g>
    </svg>
  );
}

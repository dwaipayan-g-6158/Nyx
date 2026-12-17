// Nyx's small avatar: a crescent glyph on the violet-to-cyan accent.
export function NyxMark({ className = "", size = 28 }: { className?: string; size?: number }) {
  return (
    <span
      aria-hidden
      className={"nyx-mark inline-flex shrink-0 items-center justify-center rounded-full " + className}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 24 24" width={size * 0.55} height={size * 0.55} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
      </svg>
    </span>
  );
}

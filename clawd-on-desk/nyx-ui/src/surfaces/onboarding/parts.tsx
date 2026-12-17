import type { ReactNode } from "react";

/** A small friendly creature for the welcome step and the tutorial's practice pet. */
export function PetMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id="nyx-pet-fill" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "var(--nyx-primary-soft)" }} />
          <stop offset="1" style={{ stopColor: "var(--nyx-primary)" }} />
        </linearGradient>
      </defs>
      <path d="M16 42 L22 10 L46 28 Z" fill="url(#nyx-pet-fill)" />
      <path d="M80 42 L74 10 L50 28 Z" fill="url(#nyx-pet-fill)" />
      <ellipse cx="48" cy="56" rx="36" ry="32" fill="url(#nyx-pet-fill)" />
      <ellipse cx="35" cy="52" rx="6.5" ry="8" fill="#fff" />
      <ellipse cx="61" cy="52" rx="6.5" ry="8" fill="#fff" />
      <circle cx="36.5" cy="53.5" r="3.4" fill="#1b1033" />
      <circle cx="62.5" cy="53.5" r="3.4" fill="#1b1033" />
      <path d="M41 70 Q48 76 55 70" fill="none" stroke="#1b1033" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function StepHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <header className="mb-6">
      <h1 tabIndex={-1} className="text-[26px] leading-8 font-semibold tracking-tight outline-none">
        {title}
      </h1>
      {subtitle ? <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p> : null}
    </header>
  );
}

/** Back on the left, the primary actions on the right; every step ends with one. */
export function StepFooter({ back, children }: { back?: ReactNode; children?: ReactNode }) {
  return (
    <footer className="flex h-[72px] shrink-0 items-center justify-between gap-3 border-t border-border/60 px-10">
      <div>{back}</div>
      <div className="flex items-center gap-2">{children}</div>
    </footer>
  );
}

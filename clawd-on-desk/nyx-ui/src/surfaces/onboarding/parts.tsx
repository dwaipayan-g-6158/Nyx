import type { ReactNode } from "react";
import { NyxLogo } from "@/components/NyxLogo";

/** The Nyx logo, sized by the caller's classes, for the welcome step and the tutorial's practice pet. */
export function PetMark({ className }: { className?: string }) {
  return <NyxLogo state="idle" className={className} />;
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

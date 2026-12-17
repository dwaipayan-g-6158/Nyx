import { NyxLogo, type NyxLogoState } from "@/components/NyxLogo";

// Nyx's small avatar: the logo at the size of a chat avatar.
export function NyxMark({ className = "", size = 28, state = "still" }: { className?: string; size?: number; state?: NyxLogoState }) {
  return <NyxLogo size={size} state={state} className={className} />;
}

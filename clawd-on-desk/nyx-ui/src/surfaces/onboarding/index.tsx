import type { SurfaceProps } from "@/surfaces/registry";
import Onboarding from "./Onboarding";

export default function OnboardingSurface({ bridge }: SurfaceProps) {
  return <Onboarding bridge={bridge} />;
}

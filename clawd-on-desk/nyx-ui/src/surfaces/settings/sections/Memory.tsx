import MemoryManager from "@/surfaces/memory/MemoryManager";
import type { SectionProps } from "../sections";
import { SectionHeader } from "../ui";

// The manager is plan A3's component (contract C12); this section only frames it.
export default function Memory({ bridge, t }: SectionProps) {
  return (
    <>
      <SectionHeader title={t("settings.memory.title")} description={t("settings.memory.subtitle")} />
      <MemoryManager bridge={bridge} />
    </>
  );
}

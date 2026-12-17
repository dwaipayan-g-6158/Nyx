import type { NyxBridge } from "@/lib/bridge";
import MemoryManager from "./MemoryManager";

// Not a window of its own: the Settings Memory section mounts MemoryManager (contract C12).
// This page exists so `node nyx-ui/tools/shot.mjs --surface memory` can capture the component.
export default function MemoryPreview({ bridge }: { bridge: NyxBridge }) {
  return (
    <main className="mx-auto max-w-2xl p-6">
      <MemoryManager bridge={bridge} />
    </main>
  );
}

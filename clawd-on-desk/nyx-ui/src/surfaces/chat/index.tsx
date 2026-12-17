import type { NyxBridge } from "@/lib/bridge";
import { EnginePopover } from "@/surfaces/settings/engine/EnginePopover";
import ChatSurface from "./ChatSurface";

// Plan A2's engine status sits in the chat header.
export default function ChatEntry({ bridge }: { bridge: NyxBridge }) {
  return <ChatSurface bridge={bridge} engineSlot={<EnginePopover bridge={bridge} />} />;
}

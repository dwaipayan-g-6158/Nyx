// Strings of the chat surface. English is complete; a language table holds only what is translated
// and every other key falls back to English, the same rule as createT in @/i18n (zh is English, ko
// and ja fall back key by key until they are translated). Components read the table through
// useChatStrings(), so a language change in Settings reaches an open chat (see useChatLang).
import { createContext, createElement, useContext, useMemo, type ReactNode } from "react";
import type { Lang } from "@/i18n";
import { KOKORO_FALLBACK_NOTICE, SPEECH_UNAVAILABLE_NOTICE } from "@/lib/chat/speaker";
import { MIC_ERROR_NOTICE, MIC_LOST_NOTICE, STOPPED_LISTENING_NOTICE, VOICE_ERROR_NOTICE } from "@/lib/chat/voice-loop";

const EN = {
  title: "Nyx",
  copy: "Copy",
  copied: "Copied",
  copyFailed: "Select text to copy",
  copyCode: "Copy code",
  regenerate: "Regenerate",
  readAloud: "Read aloud",
  stopReading: "Stop reading",
  stopped: "Stopped",
  latest: "↓ Latest",
  thinking: "Nyx is thinking",
  log: "Conversation",
  code: "Code",
  askNyx: "Ask Nyx",
  placeholder: "Message Nyx",
  placeholderOffline: "Waiting for Nyx's engine…",
  send: "Send",
  stop: "Stop",
  attach: "Attach a file",
  voice: "Voice",
  sourceChip: (n: number) => `Remove source (${n} passages) ×`,
  sourceLabel: (n: number) => `Source attached · ${n} passages`,
  snip: "Snip a screen area",
  snipLabel: "Screenshot · sent to Claude if connected",
  snipLabelLocal: "Screenshot · read as text on this PC",
  snipRemove: "Remove screenshot ×",
  snipNoText: "No text found in that area. Nothing attached.",
  snipFailed: "Could not read that area.",
  offline: "Nyx's engine isn't running",
  offlineDetail: "Chat works offline on this PC once the engine is up.",
  loading: "Nyx is waking up…",
  loadingDetail: "Loading the model. This takes a few seconds.",
  retry: "Retry",
  statusReady: "Ready",
  statusChecking: "Connecting…",
  statusLoading: "Waking up",
  statusOffline: "Offline",
  statusError: "Engine error",
  incognito: "Incognito",
  incognitoHint: "Chats aren't saved",
  history: "Chats",
  showHistory: "Show chats",
  hideHistory: "Hide chats",
  searchChats: "Search chats",
  newChat: "New chat",
  noChats: "No saved chats yet",
  noMatches: "No chats match",
  pinned: "Pinned",
  recent: "Recent",
  pin: (t: string) => "Pin " + t,
  unpin: (t: string) => "Unpin " + t,
  open: (t: string) => "Open " + t,
  deleteChat: "Delete chat",
  deleteChatNamed: (t: string) => "Delete " + t,
  deleteTitle: "Delete this chat?",
  deleteBody: "This removes the whole conversation from this PC. Memories Nyx saved from it stay in Memory. Messages already sent to Claude can't be recalled.",
  deleteConfirm: "Delete",
  deleteCancel: "Keep chat",
  chatDeleted: "Chat deleted",
  deleteFailed: "Couldn't delete that chat",
  close: "Close",
  modes: "Window size",
  compact: "Compact",
  conversation: "Conversation",
  workspace: "Workspace",
  emptyTitle: "Hi, I'm Nyx",
  emptyBody: "Ask me anything. Everything stays on this PC.",
  // Prompt starters that fill the composer (never send) and end where the owner types or pastes. Compact shows the first two.
  suggestions: [
    "Rewrite this to sound more professional: ",
    "Summarize this in 3 bullet points: ",
    "Explain this error and how to fix it: ",
    "Draft a polite reply to this message: ",
    "Turn these notes into action items: ",
  ],
  thinkingNeedsDefault: "Thinking mode needs the default persona. Switch back with \"use the base model\".",
  thinkingOn: "Thinking mode on",
  thinkingOff: "Thinking mode off",
  dismiss: "Dismiss",
  sendHint: "Enter to send · Shift+Enter for a new line",
  narration: "Coding agent update",
  // The voice row's status line while a session runs, and the notices the voice code raises in English.
  voiceListening: "Listening",
  voiceTranscribing: "Transcribing…",
  voiceThinking: "Thinking…",
  voiceSpeaking: "Speaking",
  voiceInterrupt: "Interrupt",
  voiceEnd: "End",
  voiceSettings: "Voice settings",
  kokoroFallback: KOKORO_FALLBACK_NOTICE,
  speechUnavailable: SPEECH_UNAVAILABLE_NOTICE,
  micLost: MIC_LOST_NOTICE,
  micError: MIC_ERROR_NOTICE,
  voiceError: VOICE_ERROR_NOTICE,
  voiceStopped: STOPPED_LISTENING_NOTICE,
  // Find in the open conversation.
  find: "Find in chat",
  findLabel: "Find in this chat",
  findNext: "Next match",
  findPrevious: "Previous match",
  findClose: "Close find",
  findNone: "No results",
  findCount: (at: number, of: number) => `${at} of ${of}`,
  // Which engine answered the latest reply (the header chip and its accessible name).
  engineClaude: "Claude",
  engineLocal: "Local",
  engineClaudeUnavailable: "Claude unavailable",
  engineClaudeAnswered: (model?: string) => (model ? `Answered by Claude, ${model}` : "Answered by Claude"),
  engineLocalFallbackAnswered: "Answered by the local model because Claude was unavailable",
  // A persona, adapter or personality swap made outside the chat.
  personaChanged: "Persona changed. Nyx started fresh.",
  personalityChanged: "Personality changed. Nyx started fresh.",
} as const;

type Widen<T> = { -readonly [K in keyof T]: T[K] extends string ? string : T[K] extends readonly string[] ? readonly string[] : T[K] };
export type ChatStrings = Widen<typeof EN>;
export type ChatTables = Partial<Record<Lang, Partial<ChatStrings>>>;

/** English: for code outside React and for tests. */
export const STRINGS: ChatStrings = EN;

// ko and ja are empty until they are translated; zh is not offered by the host and reads English.
const TABLES: ChatTables = { en: {}, ko: {}, ja: {} };

export function createChatStrings(lang: Lang, tables: ChatTables = TABLES): ChatStrings {
  return { ...EN, ...(tables[lang] ?? {}) };
}

const StringsContext = createContext<ChatStrings>(EN);

export function ChatStringsProvider({ lang, tables, children }: { lang: Lang; tables?: ChatTables; children?: ReactNode }) {
  const value = useMemo(() => createChatStrings(lang, tables), [lang, tables]);
  return createElement(StringsContext.Provider, { value }, children);
}

export function useChatStrings(): ChatStrings {
  return useContext(StringsContext);
}

const NOTICE_KEYS = ["kokoroFallback", "speechUnavailable", "micLost", "micError", "voiceError", "voiceStopped"] as const;

/** The voice code raises its notices in English; this puts them in the display language (a suffix such as the error name stays). */
export function localizeNotice(text: string, strings: ChatStrings): string {
  for (const key of NOTICE_KEYS) {
    const english = EN[key];
    if (text.startsWith(english)) return strings[key] + text.slice(english.length);
  }
  return text;
}

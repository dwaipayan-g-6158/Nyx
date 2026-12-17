// The voice settings are the chat's own (localStorage["nyx.voice"], shared with the old chat); Settings reads and writes them through the same store.
export { createVoicePrefs, VOICE_DEFAULTS, VOICE_PREFS_KEY, type VoicePrefs, type VoicePrefsStore } from "@/lib/chat/voice-prefs";

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Composer } from "./Composer";
import { ChatStringsProvider, createChatStrings, localizeNotice, STRINGS } from "./strings";
import { KOKORO_FALLBACK_NOTICE, SPEECH_UNAVAILABLE_NOTICE } from "@/lib/chat/speaker";
import { MIC_ERROR_NOTICE, MIC_LOST_NOTICE, STOPPED_LISTENING_NOTICE, VOICE_ERROR_NOTICE } from "@/lib/chat/voice-loop";

const noop = () => {};
const composer = () => (
  <Composer value="" onChange={noop} onSend={noop} onStop={noop} onAttach={noop} onMic={noop} busy={false} disabled={false} />
);

describe("chat strings", () => {
  it("ko and ja show English for every key until they are translated; zh is not offered and reads English", () => {
    for (const lang of ["en", "ko", "ja"] as const) expect(createChatStrings(lang)).toEqual(STRINGS);
    expect(createChatStrings("zh" as never)).toEqual(STRINGS);
  });

  it("a translated key wins and every other key still falls back to English", () => {
    const ko = createChatStrings("ko", { ko: { placeholder: "Nyx에게 메시지", voiceListening: "듣는 중" } });
    expect(ko.placeholder).toBe("Nyx에게 메시지");
    expect(ko.voiceListening).toBe("듣는 중");
    expect(ko.send).toBe(STRINGS.send);
    expect(ko.findCount(2, 5)).toBe("2 of 5");
    expect(createChatStrings("en", { ko: { placeholder: "x" } }).placeholder).toBe(STRINGS.placeholder);
  });

  it("the composer placeholder follows the language in the provider", () => {
    const tables = { ko: { placeholder: "Nyx에게 메시지" } };
    const { rerender } = render(<ChatStringsProvider lang="ko" tables={tables}>{composer()}</ChatStringsProvider>);
    expect(screen.getByRole("textbox", { name: "Ask Nyx" })).toHaveAttribute("placeholder", "Nyx에게 메시지");
    rerender(<ChatStringsProvider lang="en" tables={tables}>{composer()}</ChatStringsProvider>);
    expect(screen.getByRole("textbox", { name: "Ask Nyx" })).toHaveAttribute("placeholder", "Message Nyx");
    rerender(<ChatStringsProvider lang="ja" tables={tables}>{composer()}</ChatStringsProvider>);
    expect(screen.getByRole("textbox", { name: "Ask Nyx" })).toHaveAttribute("placeholder", "Message Nyx");
  });

  it("the placeholder, the push-to-talk notices and the thinking toasts are all in the table", () => {
    expect(STRINGS.placeholder).toBeTruthy();
    expect(STRINGS.placeholderOffline).toBeTruthy();
    expect(STRINGS.thinkingOn).toBeTruthy();
    expect(STRINGS.thinkingOff).toBeTruthy();
    expect(STRINGS.thinkingNeedsDefault).toBeTruthy();
    expect([STRINGS.voiceListening, STRINGS.voiceTranscribing, STRINGS.voiceThinking, STRINGS.voiceSpeaking].every(Boolean)).toBe(true);
    expect([STRINGS.kokoroFallback, STRINGS.speechUnavailable, STRINGS.micLost, STRINGS.micError, STRINGS.voiceError, STRINGS.voiceStopped]).toEqual([
      KOKORO_FALLBACK_NOTICE, SPEECH_UNAVAILABLE_NOTICE, MIC_LOST_NOTICE, MIC_ERROR_NOTICE, VOICE_ERROR_NOTICE, STOPPED_LISTENING_NOTICE,
    ]);
  });
});

describe("localizeNotice", () => {
  const ko = createChatStrings("ko", { ko: { micLost: "마이크 연결이 끊어졌습니다", micError: "마이크를 사용할 수 없습니다" } });

  it("puts the voice code's English notices in the display language, keeping an error-name suffix", () => {
    expect(localizeNotice(MIC_LOST_NOTICE, ko)).toBe("마이크 연결이 끊어졌습니다");
    expect(localizeNotice(MIC_ERROR_NOTICE + " (NotAllowedError)", ko)).toBe("마이크를 사용할 수 없습니다 (NotAllowedError)");
  });

  it("puts the Stopped listening notice in the display language", () => {
    const stopped = createChatStrings("ko", { ko: { voiceStopped: "듣기를 멈췄습니다" } });
    expect(localizeNotice(STOPPED_LISTENING_NOTICE, stopped)).toBe("듣기를 멈췄습니다");
    expect(localizeNotice(STOPPED_LISTENING_NOTICE, ko)).toBe(STOPPED_LISTENING_NOTICE);
  });

  it("leaves an untranslated notice in English and any other text alone", () => {
    expect(localizeNotice(VOICE_ERROR_NOTICE, ko)).toBe(VOICE_ERROR_NOTICE);
    expect(localizeNotice("Something else", ko)).toBe("Something else");
  });
});

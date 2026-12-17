import { describe, expect, it } from "vitest";
import { en } from "./en";
import { createT, resolveLang } from "./index";

describe("createT", () => {
  it("shows the English text for ko and ja until they are translated", () => {
    expect(createT("ko")("settings.title")).toBe(en["settings.title"]);
    expect(createT("ja")("settings.title")).toBe(en["settings.title"]);
  });

  it("returns an unknown key unchanged", () => {
    const t = createT("en") as unknown as (key: string) => string;
    expect(t("no.such.key")).toBe("no.such.key");
  });

  it("substitutes {name} style params", () => {
    expect(createT("en")("settings.reminders.seconds", { n: 10 })).toBe("10 seconds");
    expect(createT("en")("onboarding.you.greeting", { name: "Mira" })).toContain("Mira");
  });
});

describe("resolveLang", () => {
  it("maps the OS locale only when the stored choice is system", () => {
    expect(resolveLang("system", "zh-CN")).toBe("en");
    expect(resolveLang("system", "ko-KR")).toBe("ko");
    expect(resolveLang("system", "ja_JP.UTF-8")).toBe("ja");
    expect(resolveLang("ko", "en-US")).toBe("ko");
  });

  it("falls back to English for a missing or unknown stored value", () => {
    expect(resolveLang(undefined, "ko-KR")).toBe("en");
    expect(resolveLang("fr", "fr-FR")).toBe("en");
  });
});

describe("string keys used by the settings and onboarding surfaces", () => {
  const sources = import.meta.glob<string>(
    ["../surfaces/settings/**/*.tsx", "../surfaces/onboarding/**/*.tsx", "!../surfaces/**/*.test.tsx"],
    { query: "?raw", import: "default", eager: true },
  );

  it("all exist in en.ts", () => {
    const files = Object.entries(sources);
    expect(files.length).toBeGreaterThan(0);
    const missing: string[] = [];
    for (const [file, text] of files) {
      const used = [
        ...text.matchAll(/\bt\(\s*"([^"]+)"/g),
        ...text.matchAll(/\b\w*Key:\s*"([^"]+)"/g),
      ];
      for (const [, key] of used) if (!Object.hasOwn(en, key)) missing.push(file + ": " + key);
    }
    expect(missing).toEqual([]);
  });
});

"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  SUPPORTED_LANGS,
  STORED_LANGS,
  mapOsLocale,
  resolveEffectiveLang,
} = require("../src/locale-resolver");

describe("locale-resolver", () => {
  it("exposes supported and stored language lists", () => {
    assert.deepStrictEqual(SUPPORTED_LANGS, ["en", "ko", "ja"]);
    assert.deepStrictEqual(STORED_LANGS, ["system", "en", "ko", "ja"]);
  });

  describe("mapOsLocale", () => {
    const cases = [
      ["en-US", "en"],
      ["en", "en"],
      ["fr-FR", "en"],
      ["zh-CN", "en"],
      ["zh_CN.UTF-8", "en"],
      ["zh-Hans", "en"],
      ["zh-Hans-CN", "en"],
      ["zh-TW", "en"],
      ["zh_TW", "en"],
      ["zh-HK", "en"],
      ["zh-Hant", "en"],
      ["zh-Hant-TW", "en"],
      ["ko", "ko"],
      ["ko-KR", "ko"],
      ["ja", "ja"],
      ["ja_JP.UTF-8", "ja"],
      ["", "en"],
      [null, "en"],
      [undefined, "en"],
    ];
    for (const [input, expected] of cases) {
      it(`maps ${JSON.stringify(input)} → ${expected}`, () => {
        assert.strictEqual(mapOsLocale(input), expected);
      });
    }
  });

  describe("resolveEffectiveLang", () => {
    it("returns the stored lang when it's a concrete UI language", () => {
      assert.strictEqual(resolveEffectiveLang("en"), "en");
      assert.strictEqual(resolveEffectiveLang("zh"), "en");
      assert.strictEqual(resolveEffectiveLang("zh-TW"), "en");
      assert.strictEqual(resolveEffectiveLang("ko"), "ko");
      assert.strictEqual(resolveEffectiveLang("ja"), "ja");
    });

    it("falls back to en for unknown stored values", () => {
      assert.strictEqual(resolveEffectiveLang(null), "en");
      assert.strictEqual(resolveEffectiveLang(""), "en");
      assert.strictEqual(resolveEffectiveLang("fr"), "en");
      assert.strictEqual(resolveEffectiveLang("zh-Hans"), "en");
    });

    it("resolves system via getOsLocale", () => {
      assert.strictEqual(resolveEffectiveLang("system", () => "zh-CN"), "en");
      assert.strictEqual(resolveEffectiveLang("system", () => "zh-TW"), "en");
      assert.strictEqual(resolveEffectiveLang("system", () => "ja-JP"), "ja");
      assert.strictEqual(resolveEffectiveLang("system", () => "ko"), "ko");
      assert.strictEqual(resolveEffectiveLang("system", () => "en-US"), "en");
      assert.strictEqual(resolveEffectiveLang("system", () => "fr-FR"), "en");
    });

    it("falls back gracefully when getOsLocale throws or is missing", () => {
      assert.strictEqual(resolveEffectiveLang("system"), "en");
      assert.strictEqual(resolveEffectiveLang("system", () => { throw new Error("nope"); }), "en");
      assert.strictEqual(resolveEffectiveLang("system", () => null), "en");
    });
  });
});

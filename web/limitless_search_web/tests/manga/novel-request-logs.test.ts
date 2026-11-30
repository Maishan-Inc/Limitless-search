import assert from "node:assert/strict";
import test from "node:test";
import { novelRequestLogCopy } from "../../src/lib/novel-request-log-i18n";

test("novel request log translations cover all UI labels in all supported languages", () => {
  const languages = ["zh", "zh-TW", "en", "ja", "ru", "fr"] as const;
  const keys = Object.keys(novelRequestLogCopy.zh) as Array<keyof typeof novelRequestLogCopy.zh>;
  assert.ok(keys.length > 15);
  for (const language of languages) {
    for (const key of keys) assert.ok(novelRequestLogCopy[language][key].trim(), `${language}.${key} must not be empty`);
    assert.ok(novelRequestLogCopy[language].retention.includes("{days}"));
  }
});

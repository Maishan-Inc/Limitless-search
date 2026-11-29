import test from "node:test";
import assert from "node:assert/strict";
import { mangaCopy, mangaErrorText, mangaStateText, mangaText } from "../../src/lib/manga-i18n";
import { mangaReaderCopy } from "../../src/lib/manga-reader-i18n";
import { mangaLibraryCopy } from "../../src/lib/manga-library-i18n";
import { downloadFailureText, mangaDownloadCopy } from "../../src/lib/manga-download-i18n";
import { mangaSourceCopy, mangaSourceName } from "../../src/lib/manga-source-i18n";
import { mangaCountText, mangaShowingText } from "../../src/lib/manga-count-i18n";
import { mangaDate, mangaNumber } from "../../src/lib/manga/format";
import { mangaError } from "../../src/lib/manga/errors";
import { DOWNLOAD_BOUNDS, MiB } from "../../src/lib/manga/download/limits";
import { PROVIDER_IDS, type ErrorCode, type RequestState } from "../../src/lib/manga/types";
import type { Language } from "../../src/lib/locale";
const languages: Language[] = ["zh", "zh-TW", "en", "ja", "ru", "fr"];
test("all six languages contain complete nonempty UI dictionaries and distinct failure/empty/configuration states", () => {
  for (const dictionary of [mangaCopy, mangaReaderCopy, mangaLibraryCopy, mangaDownloadCopy, mangaSourceCopy]) {
    const keys = Object.keys(dictionary.zh);
    for (const language of languages) { assert.deepEqual(Object.keys(dictionary[language]), keys); assert.ok(Object.values(dictionary[language]).every(v => typeof v === "string" && v.trim())); }
  }
  const states: RequestState[] = ["empty", "partial", "unverified", "unavailable", "unconfigured", "success", "cancelled", "loading", "timeout", "rate_limited", "access_failed", "parse_failed"];
  const errors: ErrorCode[] = ["TIMEOUT", "CANCELLED", "RATE_LIMITED", "ACCESS_FAILED", "HTTP_ERROR", "PARSE_FAILED", "UNAVAILABLE", "UNCONFIGURED", "INVALID_REQUEST", "INVALID_KEYWORD_LENGTH", "SEARCH_MATCH_UNVERIFIED", "INVALID_IMAGE", "IMAGE_TOO_LARGE", "EXPIRED_IMAGE", "NODE_UNCONFIGURED", "NODE_UNAUTHORIZED", "PROTOCOL_MISMATCH", "SOURCE_DISABLED", "SOURCE_CONFIG_UNAVAILABLE"];
  for (const language of languages) {
    assert.equal(new Set(states.map(s => mangaStateText(s, language))).size, states.length);
    for (const code of errors) { const text = mangaErrorText(mangaError("dm5", "search", code, { httpStatus: 403 }), language); assert.ok(text && !text.includes("undefined") && !/\{\w+\}/.test(text)); }
    assert.notEqual(mangaErrorText(mangaError("dm5", "search", "NODE_UNCONFIGURED"), language), mangaErrorText(mangaError("dm5", "search", "SOURCE_DISABLED"), language));
    assert.notEqual(mangaDownloadCopy[language].complete, mangaDownloadCopy[language].incomplete); assert.notEqual(mangaDownloadCopy[language].generated, mangaDownloadCopy[language].initiated); assert.notEqual(mangaDownloadCopy[language].initiated, mangaDownloadCopy[language].saved);
    assert.ok(PROVIDER_IDS.every(id => mangaSourceName(id, language)));
  }
});
test("plural grammar covers English/French singular and Russian one/few/many with zero and long counts", () => {
  assert.equal(mangaCountText("chapters", 1, "en"), "1 chapter"); assert.equal(mangaCountText("chapters", 0, "en"), "0 chapters"); assert.equal(mangaCountText("chapters", 2, "en"), "2 chapters");
  assert.equal(mangaCountText("results", 1, "fr"), "1 titre"); assert.equal(mangaCountText("results", 2, "fr"), "2 titres");
  for (const [n, ending] of [[1, "глава"], [2, "главы"], [5, "глав"], [11, "глав"], [21, "глава"], [22, "главы"]] as const) assert.equal(mangaCountText("chapters", n, "ru"), `${n} ${ending}`);
  for (const language of languages) for (const n of [0, 1, 2, 5, 11, 21, 1.5, 1000, 10000]) for (const kind of ["results", "chapters", "selected", "retryIn"] as const) { const text = mangaCountText(kind, n, language); assert.ok(text.includes(mangaNumber(n, language))); assert.ok(!text.includes("{n}")); }
  assert.equal(mangaShowingText(1, 1, "en"), "Showing 1 / 1 chapter"); assert.equal(mangaText("{n} · {id}", { n: 10000, id: "原始/ID🌊" }, "en"), "10,000 · 原始/ID🌊");
});
test("dates use locale and explicit browser time zone; invalid dates remain unknown", () => {
  const date = "2026-11-21T00:30:00Z";
  for (const language of languages) {
    const text = mangaDate(date, language, { timeZone: "Asia/Shanghai", dateStyle: "medium", timeStyle: "short" }); assert.ok(text); assert.equal(text, new Intl.DateTimeFormat(language === "zh" ? "zh-CN" : language, { timeZone: "Asia/Shanghai", dateStyle: "medium", timeStyle: "short" }).format(Date.parse(date)));
  }
  assert.notEqual(mangaDate(date, "en", { timeZone: "Asia/Shanghai", timeStyle: "short" }), mangaDate(date, "en", { timeZone: "UTC", timeStyle: "short" })); assert.equal(mangaDate("invalid", "en"), null); assert.equal(mangaDate(NaN, "zh"), null);
});
test("download limit text matches the current protocol limit and long state copy preserves data values", () => {
  for (const language of languages) {
    const limit = downloadFailureText({ code: "IMAGE_LIMIT", attempts: 0, retryable: false }, language); assert.ok(limit.includes(`${mangaNumber(DOWNLOAD_BOUNDS.imageBytes / MiB, language)} MiB`)); assert.ok(!limit.includes("{limit}"));
    assert.ok(mangaSourceCopy[language].behavior.length > 40); assert.ok(mangaDownloadCopy[language].life.length > 40); assert.ok(mangaLibraryCopy[language].clearHistoryScope.length > 40);
    assert.equal(mangaText("{id} / {chapter}", { id: "/原始/Unicode🌊", chapter: "同名原章" }, language), "/原始/Unicode🌊 / 同名原章");
  }
});

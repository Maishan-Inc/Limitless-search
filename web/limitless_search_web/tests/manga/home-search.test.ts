import assert from "node:assert/strict";
import test from "node:test";
import { homeSearchType, homeSearchTypeHref, mangaHomeHref } from "../../src/lib/home-search";
import { parseSearchContext, searchContextParams, siteMangaSearchContext } from "../../src/lib/manga/routes";
import { MANGA_SOURCES } from "../../src/lib/manga/sources";
import { mangaLatestChapterBadge, mangaUpdateBadge } from "../../src/lib/manga/card-display";

test("switching to cloud retains the draft and interface language without manga filters", () => {
  const url = new URL(homeSearchTypeHref("cloud", "  中文 / ?& +  ", "fr"), "https://search.example");
  assert.equal(url.pathname, "/");
  assert.equal(url.searchParams.get("q"), "  中文 / ?& +  ");
  assert.equal(url.searchParams.get("lang"), "fr");
  assert.equal(url.searchParams.get("type"), "cloud");
  for (const key of ["sources", "pages", "contentLanguage", "resultSources", "draft"]) assert.equal(url.searchParams.has(key), false);
  assert.equal(homeSearchType("unexpected"), "cloud");
});

test("switching a filled input to manga creates an unsubmitted draft in the current language", () => {
  const url = new URL(homeSearchTypeHref("manga", "One Piece", "en"), "https://search.example");
  assert.equal(url.searchParams.get("draft"), "1");
  const context = parseSearchContext(url.searchParams, "en");
  assert.equal(context.keyword, "One Piece");
  assert.equal(context.contentLanguage, "en");
  assert.deepEqual(context.providers, ["mangaplus"]);
  assert.deepEqual(context.pages, {});
});

test("legacy manga search and return links keep observed source pages and display choices on home", () => {
  const query = new URLSearchParams(searchContextParams({ keyword: "火影 / ?&", contentLanguage: "zh", providers: ["dm5", "tuku"], pages: { dm5: 3, tuku: 2 } }, "zh-TW"));
  query.set("view", "groups");
  query.set("sort", "updated");
  const url = new URL(mangaHomeHref(query), "https://search.example");
  assert.equal(url.pathname, "/");
  assert.equal(url.searchParams.get("type"), "manga");
  assert.equal(url.searchParams.get("view"), "groups");
  assert.equal(url.searchParams.get("sort"), "updated");
  assert.deepEqual(parseSearchContext(url.searchParams, "zh-TW"), { keyword: "火影 / ?&", contentLanguage: "zh", providers: ["dm5", "tuku"], pages: { dm5: 3, tuku: 2 } });
  assert.equal(query.has("type"), false);
});

test("comic badges distinguish source chapter updates, source titles and unknown updates", () => {
  assert.equal(mangaUpdateBadge({ latestChapterTitle: "第120话" }, "zh"), "更新至第120话");
  assert.equal(mangaUpdateBadge({ latestChapterTitle: "12.5" }, "en"), "Updated to chapter 12.5");
  assert.equal(mangaUpdateBadge({ latestChapterTitle: "番外：新的旅程" }, "zh"), "更新至番外：新的旅程");
  assert.equal(mangaUpdateBadge({ latestChapterTitle: "更新至第9话" }, "zh"), "更新至第9话");
  assert.equal(mangaUpdateBadge({ latestChapterTitle: "开始阅读", publication: "ongoing" }, "zh"), "连载中");
  assert.equal(mangaUpdateBadge({ latestChapterTitle: "查看詳情", publication: "completed" }, "zh-TW"), "已完結");
  assert.equal(mangaUpdateBadge({ latestChapterTitle: "Read now →", publication: "unknown" }, "en"), null);
  assert.equal(mangaUpdateBadge({ latestChapterTitle: "立即阅读" }, "zh"), null);
  assert.equal(mangaUpdateBadge({ publication: "completed" }, "zh-TW"), "已完結");
  assert.equal(mangaUpdateBadge({ publication: "unknown" }, "zh"), null);
  assert.equal(mangaUpdateBadge({}, "en"), null);
});

test("unified comic badges select the latest explicit chapter across routes without changing source records", () => {
  const items = [{ latestChapterTitle: "第9话", updatedAt: "2026-11-28T00:00:00Z" }, { latestChapterTitle: "更新至第120话", updatedAt: "2026-11-20T00:00:00Z" }, { latestChapterTitle: "第12.5话" }];
  const before = structuredClone(items);
  assert.equal(mangaLatestChapterBadge(items, "zh"), "更新至第120话");
  assert.equal(mangaLatestChapterBadge([...items].reverse(), "zh"), "更新至第120话");
  assert.equal(mangaLatestChapterBadge([{ latestChapterTitle: "Chapter 9" }, { latestChapterTitle: "Chapter 12.5" }], "en"), "Updated to Chapter 12.5");
  assert.deepEqual(items, before);
});

test("unified comic badges fall back to dated chapter titles and never invent unknown chapters", () => {
  assert.equal(mangaLatestChapterBadge([{ latestChapterTitle: "最终章", updatedAt: "2026-11-20T00:00:00Z" }, { latestChapterTitle: "番外：新的旅程", updatedAt: "2026-11-28T00:00:00Z" }], "zh"), "更新至番外：新的旅程");
  assert.equal(mangaLatestChapterBadge([{ latestChapterTitle: "  " }, { latestChapterTitle: "开始阅读", publication: "ongoing" }, { publication: "completed", updatedAt: "2026-11-28T00:00:00Z" }], "zh"), null);
  assert.equal(mangaLatestChapterBadge([], "zh"), null);
});

test("homepage manga searches use the website language instead of an old URL's content language and sources", () => {
  const params = new URLSearchParams({ q: "One Piece", contentLanguage: "zh", sources: "dm5,tuku", pages: "dm5:3,tuku:2" });
  const before = params.toString();
  const sources = MANGA_SOURCES.map(source => ({ id: source.id, enabled: true }));
  assert.deepEqual(siteMangaSearchContext(params, "en", sources), { keyword: "One Piece", contentLanguage: "en", providers: ["mangaplus"], pages: {} });
  assert.deepEqual(siteMangaSearchContext(params, "ja", sources), { keyword: "One Piece", contentLanguage: "ja", providers: ["tonarinoyj", "ganganonline", "ganma"], pages: {} });
  assert.equal(params.toString(), before);
});

test("homepage source selection and order come from administrator settings, including when URL filters disagree", () => {
  const sources = MANGA_SOURCES.map(source => ({ id: source.id, enabled: !["dm5", "dongman"].includes(source.id) })).reverse();
  const context = siteMangaSearchContext(new URLSearchParams({ q: "原作", contentLanguage: "zh", sources: "dm5", pages: "dm5:5" }), "zh", sources);
  assert.deepEqual(context, { keyword: "原作", contentLanguage: "zh", providers: ["manhuagui", "manben", "rumanhua", "dumanwu", "tuku"], pages: {} });
});

test("same-language return links retain valid source pages while disabled sources lose theirs", () => {
  const sources = MANGA_SOURCES.map(source => ({ id: source.id, enabled: source.id !== "dm5" }));
  const context = siteMangaSearchContext(new URLSearchParams({ q: "原作", contentLanguage: "zh", sources: "dm5,tuku,manben", pages: "dm5:5,tuku:3,manben:101" }), "zh", sources);
  assert.deepEqual(context.pages, { tuku: 3 });
  assert.equal(context.providers.includes("dm5"), false);
});

test("homepage searches cannot revive disabled sources or fall back to another content language", () => {
  const params = new URLSearchParams({ q: "原作", sources: "dm5,tuku" });
  const disabled = MANGA_SOURCES.map(source => ({ id: source.id, enabled: false }));
  assert.deepEqual(siteMangaSearchContext(params, "zh", disabled), { keyword: "原作", contentLanguage: "zh", providers: [], pages: {} });
  assert.deepEqual(siteMangaSearchContext(params, "zh-TW", disabled.map(source => ({ ...source, enabled: true }))), { keyword: "原作", contentLanguage: "zh-TW", providers: [], pages: {} });
});

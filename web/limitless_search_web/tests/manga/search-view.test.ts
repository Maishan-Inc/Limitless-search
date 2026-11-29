import assert from "node:assert/strict";
import test from "node:test";
import { confirmMangaDisplayGroup, displayMemberKey, displayTitleKey, mangaDisplayGroups, mangaGroupCandidates, mangaSearchResultView, prepareMangaSearchResults, rememberMangaDisplayGroups } from "../../src/lib/manga/search-view";
import { mangaSearchDisplayParams, parseMangaSearchDisplay, preserveMangaSearchDisplay, type MangaSearchDisplay } from "../../src/lib/manga/search-display";
import { sourceUpdatedTime } from "../../src/lib/manga/format";
import { mangaResultsCopy, mangaResultCounts } from "../../src/lib/manga-results-i18n";
import { mangaDetailHref, mangaReaderHref, parseSearchContext, searchContextParams } from "../../src/lib/manga/routes";
import { PROVIDER_IDS, itemKey, chapterKey, type MangaItem, type ProviderId, type SourceSearchResult } from "../../src/lib/manga/types";
import { parseSearch } from "../../src/lib/manga/providers/parsers";
import { BOOKSHELF_KEY, MANGA_HISTORY_KEY, readBookshelf, removeBookshelfItem, saveMangaHistory, setBookshelfItem } from "../../src/lib/manga/library-storage";
import { READER_PROGRESS_KEY, writeProgress } from "../../src/lib/manga/reader-storage";

const work = (providerId: ProviderId, title: string, itemId = "/原始/ID%2F/🌊/", extra: Partial<MangaItem> = {}): MangaItem => ({ providerId, itemId, title, sourceUrl: `https://www.${providerId === "tuku" ? "tuku.cc" : providerId === "dm5" ? "dm5.com" : "manben.com"}/original/`, ...extra });
const results = (...items: MangaItem[]) => {
  const value: Partial<Record<ProviderId, SourceSearchResult>> = {};
  for (const id of PROVIDER_IDS) if (items.some(i => i.providerId === id)) value[id] = { providerId: id, state: "success", fromCache: false, completedAt: "2099-01-01T00:00:00Z", data: { providerId: id, match: "source_search", items: items.filter(i => i.providerId === id), pagination: { current: { kind: "page", page: 1 }, next: { kind: "cursor", cursor: "original/next/🌊" }, hasMore: true } } };
  return value;
};
const grouped: MangaSearchDisplay = { mode: "groups", sort: "title", providers: null };

test("title comparison handles simplified/traditional and Unicode formatting without erasing meaningful qualifiers", () => {
  assert.equal(displayTitleKey("  轉生史萊姆日記　"), displayTitleKey("转生史莱姆日记"));
  assert.equal(displayTitleKey("ＯＮＥ　ＰＩＥＣＥ"), displayTitleKey("one piece"));
  for (const title of ["海贼王 外传", "海贼王外传", "海贼王 轻小说", "海贼王2", "海贼 王", "海贼王/新篇"]) assert.notEqual(displayTitleKey(title), displayTitleKey("海賊王"));
  assert.notEqual(displayTitleKey("C++"), displayTitleKey("C#"));
  assert.notEqual(displayTitleKey("X-Y"), displayTitleKey("XY"));
});
test("homonyms, conflicting authors, missing metadata and distinct same-source works never auto-merge", () => {
  const items = [work("tuku", "同名", "/one", { authors: ["甲"] }), work("dm5", "同名", "/two", { authors: ["乙"] }), work("tuku", "同名", "/another"), work("manben", "同名"), work("dm5", "同名 外传", "/extra")];
  const entries = prepareMangaSearchResults(results(...items));
  assert.equal(mangaSearchResultView(entries, [], grouped).blocks.length, 5);
  assert.equal(mangaGroupCandidates(entries).length, 1);
  assert.equal(confirmMangaDisplayGroup([items[0], items[2]]), null);
  assert.equal(confirmMangaDisplayGroup([items[0], items[4]]), null);
});
test("duplicate links dedupe only an identical provider/item/source identity and never modify raw titles or IDs", () => {
  const a = work("tuku", "原始 漫画", "/a/🌊", { sourceId: "源/Unicode😀" }), b = { ...a, sourceId: "另一个" }, c = work("dm5", a.title, a.itemId, { sourceId: a.sourceId });
  const input = results(a, a, b, c), before = JSON.stringify(input);
  const entries = prepareMangaSearchResults(input);
  assert.equal(entries.length, 3); assert.equal(entries[0].item, a);
  assert.notEqual(displayMemberKey(a), displayMemberKey(b));
  assert.equal(itemKey(a), itemKey(b)); // Display logic must not redefine the original protocol key.
  assert.equal(JSON.stringify(input), before);
});
test("explicit DisplayGroups expand original members and filter counts reflect only fetched current pages", () => {
  const a = work("tuku", "海贼王"), b = work("dm5", "海賊王"), c = work("manben", "另一个作品");
  const entries = prepareMangaSearchResults(results(a, b, c)), group = confirmMangaDisplayGroup([a, b])!;
  assert.equal(group.basis, "user_confirmed"); assert.deepEqual(group, confirmMangaDisplayGroup([b, a]));
  const full = mangaSearchResultView(entries, [group], grouped);
  assert.equal(full.itemCount, 3); assert.equal(full.groupCount, 1); assert.equal(full.blocks.length, 2);
  const one = mangaSearchResultView(entries, [group], { ...grouped, providers: ["tuku"] });
  assert.equal(one.itemCount, 1); assert.equal(one.groupCount, 0); assert.equal(one.blocks[0].entries[0].item, a);
  assert.equal(mangaSearchResultView(entries, [group], { ...grouped, providers: [] }).blocks.length, 0);
  assert.equal(mangaSearchResultView(entries, [group], { ...grouped, mode: "sources" }).groupCount, 0);
});
test("stale, cross-page, overlapping or same-provider groups cannot hide original results", () => {
  const a = work("tuku", "同名"), b = work("dm5", "同名"), c = work("manben", "同名");
  const ab = confirmMangaDisplayGroup([a, b])!, bc = confirmMangaDisplayGroup([b, c])!, entries = prepareMangaSearchResults(results(a, b, c));
  assert.equal(mangaSearchResultView(entries, [ab, bc], grouped).itemCount, 3);
  assert.equal(mangaSearchResultView(entries, [ab, bc], grouped).blocks.flatMap(b => b.entries).length, 3);
  const next = prepareMangaSearchResults(results({ ...a, itemId: "/page2" }, b));
  assert.equal(mangaSearchResultView(next, [ab], grouped).groupCount, 0);
  assert.equal(mangaSearchResultView(entries, [{ ...ab, members: [a, { ...a, itemId: "/different" }] }], grouped).blocks.length, 3);
});
test("group ordering uses its best known update while expanded members keep source order", () => {
  const a = work("tuku", "项目甲", "/one", { updatedAt: "2026-11-01T00:00:00Z" });
  const b = work("dm5", "項目甲", "/two", { updatedAt: "2026-11-21T00:00:00Z" });
  const c = work("manben", "其他作品", "/three", { updatedAt: "2026-11-20T00:00:00Z" });
  const group = confirmMangaDisplayGroup([a, b])!;
  const view = mangaSearchResultView(prepareMangaSearchResults(results(a, b, c)), [group], { ...grouped, sort: "updated" });
  assert.equal(view.blocks[0].group, group);
  assert.deepEqual(view.blocks[0].entries.map(e => e.item), [a, b]);
  assert.equal(view.blocks[1].entries[0].item, c);
});
test("title/update sorting is deterministic across completion order and languages; unknown updates stay last", () => {
  const old = work("tuku", "Z", "/old", { updatedAt: "2026-11-01T12:00:00+08:00" }), newer = work("dm5", "Y", "/new", { updatedAt: "2026-11-20T00:00:00Z" }), unknown = work("manben", "A", "/unknown"), invalid = work("tuku", "B", "/invalid", { updatedAt: "yesterday" });
  const input = results(old, newer, unknown, invalid), entries = prepareMangaSearchResults(input);
  const sorted = mangaSearchResultView(entries, [], { ...grouped, sort: "updated" }).entries;
  assert.deepEqual(sorted.map(e => e.item.itemId), ["/new", "/old", "/unknown", "/invalid"]);
  const reversed = Object.fromEntries(Object.entries(input).reverse());
  assert.deepEqual(mangaSearchResultView(prepareMangaSearchResults(reversed), [], grouped).entries.map(e => e.key), mangaSearchResultView(entries, [], grouped).entries.map(e => e.key));
  assert.equal(sourceUpdatedTime("2026-02-30T00:00:00Z"), null); assert.equal(sourceUpdatedTime("2026-11-21"), null); assert.equal(sourceUpdatedTime("2026-11-21T24:00:00Z"), null);
  assert.equal(sourceUpdatedTime("2024-02-29T00:00:00Z"), Date.parse("2024-02-29T00:00:00Z"));
  assert.equal(entries.find(e => e.item === unknown)!.updatedTime, null); // completedAt is deliberately in 2099.
});
test("display filters/order preserve query, exact next-page chain, sid, chapter route and all original identity", () => {
  const original = new URLSearchParams("q=海贼&sources=dm5,tuku&pages=tuku:2&sid=原始/🌊&cf=番外&focus=原章/🌊");
  const display: MangaSearchDisplay = { mode: "groups", sort: "updated", providers: ["tuku"] };
  const next = mangaSearchDisplayParams(original, display);
  for (const key of ["q", "sources", "pages", "sid", "cf", "focus"]) assert.equal(next.get(key), original.get(key));
  assert.deepEqual(parseSearchContext(next), parseSearchContext(original));
  assert.deepEqual(parseMangaSearchDisplay(next), display);
  const item = work("tuku", "标题", "/原始/ID%2F/🌊", { sourceId: "编号/🌊" }), chapter = { ...item, chapterId: "/原始章/🌊" }, before = chapterKey(chapter);
  assert.match(mangaDetailHref("/comics", item, next.toString()), /resultView=groups/);
  const href = mangaReaderHref("/comics", chapter, next.toString()); assert.match(href, /resultSort=updated/); assert.equal(chapterKey(chapter), before);
  const back = new URLSearchParams(preserveMangaSearchDisplay(searchContextParams(parseSearchContext(next), "fr"), next));
  assert.deepEqual(parseSearchContext(back), parseSearchContext(original)); assert.deepEqual(parseMangaSearchDisplay(back), display);
  assert.deepEqual(parseMangaSearchDisplay(new URLSearchParams("resultSources=unknown")).providers, []);
});
test("grouping and display preference changes leave shelf/history/progress bytes and deletion isolation intact", () => {
  const data = new Map<string, string>(), storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
  const a = work("tuku", "同名"), b = work("dm5", "同名");
  assert.ok(setBookshelfItem(storage, a, true).ok); assert.ok(setBookshelfItem(storage, b, true).ok);
  assert.ok(saveMangaHistory(storage, { keyword: "同名", providers: ["tuku", "dm5"], pages: {} }).ok);
  assert.ok(writeProgress(storage, { version: 1, ...a, chapterId: "/原章/🌊", imageId: "/原章/🌊#1", pageIndex: 0, pageCount: 1, offset: 0, updatedAt: Date.now() }));
  const before = JSON.stringify([...data]); const group = confirmMangaDisplayGroup([a, b])!;
  mangaSearchResultView(prepareMangaSearchResults(results(a, b)), [group], { ...grouped, providers: ["tuku"] }, [...PROVIDER_IDS].reverse());
  assert.equal(JSON.stringify([...data]), before);
  assert.ok(removeBookshelfItem(storage, a).ok); assert.equal(readBookshelf(storage).records[0].item.providerId, "dm5");
  assert.equal(data.get(MANGA_HISTORY_KEY), new Map(JSON.parse(before)).get(MANGA_HISTORY_KEY)); assert.equal(data.get(READER_PROGRESS_KEY), new Map(JSON.parse(before)).get(READER_PROGRESS_KEY)); assert.ok(data.has(BOOKSHELF_KEY));
});
test("explicit groups are bounded session display state and do not auto-confirm other queries", () => {
  const group = confirmMangaDisplayGroup([work("tuku", "同名"), work("dm5", "同名")])!;
  rememberMangaDisplayGroups("query/page1", [group]); assert.equal(mangaDisplayGroups("query/page1")[0].groupId, group.groupId); assert.deepEqual(mangaDisplayGroups("query/page2"), []);
  for (let n = 0; n < 21; n++) rememberMangaDisplayGroups(`query${n}`, [group]); assert.deepEqual(mangaDisplayGroups("query/page1"), []);
});
test("source search preserves an original title ending in 漫画", () => {
  const parsed = parseSearch("tuku", '<html><title>搜索</title><div id="search"><div class="swiper-card-item"><a title="少女漫画" href="/manga-1/">少女漫画</a></div></div></html>', { keyword: "少女", pagination: { kind: "page", page: 1 } });
  assert.equal(parsed.items[0].title, "少女漫画");
});
test("new result controls and zero/one/many counts have six complete localized copies", () => {
  for (const [language, copy] of Object.entries(mangaResultsCopy)) {
    assert.ok(Object.values(copy).every(text => typeof text === "string" && !!text.trim()));
    for (const count of [0, 1, 2, 5, 21]) assert.ok(mangaResultCounts(count, count, language as keyof typeof mangaResultsCopy));
  }
  assert.match(mangaResultCounts(1, 1, "en"), /1 source title · 1 confirmed group$/);
  assert.match(mangaResultCounts(2, 2, "ru"), /произведения · 2 группы/);
});

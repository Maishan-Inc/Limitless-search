import assert from "node:assert/strict";
import test from "node:test";
import { LANGUAGE_CODES } from "../../src/lib/locale";
import { MangaSearchClient } from "../../src/lib/manga/client";
import { searchCacheKey } from "../../src/lib/manga/cache";
import { MangaSearchController } from "../../src/lib/manga/search-controller";
import { eligibleSearchSources, languageSearchSources, sourceSupportsOperation, MANGA_SOURCES } from "../../src/lib/manga/sources";
import { defaultMangaSources, defaultSourcePreferences, effectiveMangaSources, parseMangaSourceSettings, parsePublicMangaSourceConfig, parseSourcePreferences, type PublicMangaSourceConfig } from "../../src/lib/manga/source-settings";
import { MangaSourceSettingsStore } from "../../src/lib/manga/source-settings-store";
import { mangaHistoryContext, mangaHistoryKey, MANGA_HISTORY_KEY, readMangaHistory, saveMangaHistory } from "../../src/lib/manga/library-storage";
import { parseSearchContext, searchContextParams, switchSearchContentLanguage, mangaDetailHref, parseMangaRoute, encodeItemId, type MangaSearchContext } from "../../src/lib/manga/routes";
import { cardElementId, browsePosition, rememberBrowse, searchBrowseKey } from "../../src/lib/manga/browse-position";
import { preserveMangaSearchDisplay } from "../../src/lib/manga/search-display";
import { displayMemberKey, confirmMangaDisplayGroup, mangaGroupCandidates, prepareMangaSearchResults } from "../../src/lib/manga/search-view";
import { MangaDiagnostics, OPERATIONS } from "../../src/lib/manga/capabilities";
import { MangaRequestError } from "../../src/lib/manga/errors";
import { createMangaSourceAdapters } from "../../src/lib/manga/providers";
import { createSearchOnlyMangaAdapters } from "../../src/lib/manga/search-transport";
import { nodeSearchPayload, parseNodeSearchPayload, MANGA_NODE_PROTOCOL, MANGA_SEARCH_PROTOCOL } from "../../src/lib/manga/node-protocol";
import { parseImagePayload, parseSourcePayload } from "../../src/lib/manga/node-source-protocol";
import { mangaLanguageCopy, mangaContentLanguageName } from "../../src/lib/manga-language-i18n";
import { mangaErrorText, mangaStateText } from "../../src/lib/manga-i18n";
import { itemKey, chapterKey, LEGACY_PROVIDER_IDS, SEARCH_ONLY_PROVIDER_IDS, PROVIDER_IDS, type ContentLanguage, type MangaAdapter, type MangaItem, type ProviderId, type SearchPage, type SearchRequest, type SourceSearchResult } from "../../src/lib/manga/types";

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const errorCode = (error: unknown) => error instanceof MangaRequestError ? error.diagnostic.code : undefined;
function storage() {
  const entries = new Map<string, string>();
  return { entries, getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => { entries.set(key, value); } };
}
const config = (): PublicMangaSourceConfig => ({ ...defaultMangaSources(), policyState: "default", revision: null, nodeState: "unconfigured" });
const request = (contentLanguage: ContentLanguage): SearchRequest => ({ keyword: "ONE PIECE", contentLanguage, pagination: { kind: "page", page: 1 } });
const page = (id: ProviderId, r: SearchRequest): SearchPage => ({ providerId: id, contentLanguage: r.contentLanguage, match: "source_search", items: [{ providerId: id, contentLanguage: r.contentLanguage, itemId: "100", title: r.keyword, sourceUrl: `${MANGA_SOURCES.find(s => s.id === id)!.origin}/work/100` }], pagination: { current: r.pagination, next: null, hasMore: false } });

test("six content languages route to verified search registrations without Chinese fallback", () => {
  const expected = { zh: [...LEGACY_PROVIDER_IDS, "dongman"], "zh-TW": [], en: ["mangaplus"], ja: ["tonarinoyj", "ganganonline", "ganma"], ru: ["mangaplus"], fr: ["mangaplus"] };
  for (const language of LANGUAGE_CODES) assert.deepEqual(languageSearchSources(language), expected[language]);
  assert.equal(new Set(MANGA_SOURCES.map(s => s.id)).size, PROVIDER_IDS.length);
});

test("global switch, local preference, current selection, language and actual adapter all govern admission", async () => {
  const global = config(); global.sources.find(s => s.providerId === "tonarinoyj")!.enabled = false;
  const local = { ...defaultSourcePreferences(), enabled: { tonarinoyj: true, ganma: false } };
  const sources = effectiveMangaSources(global, local);
  assert.deepEqual(eligibleSearchSources("ja", [...PROVIDER_IDS], sources), ["ganganonline"]);
  assert.deepEqual(eligibleSearchSources("ja", ["ganma"], sources), []);
  assert.deepEqual(eligibleSearchSources("ja", [...PROVIDER_IDS], sources, ["ganma"]), []);
  assert.deepEqual(eligibleSearchSources("zh-TW", [...PROVIDER_IDS], sources), []);
  const client = new MangaSearchClient({ adapters: [{ providerId: "ganma", search: async r => page("ganma", r) }] });
  assert.deepEqual(client.searchProviders("ja", [...PROVIDER_IDS]), ["ganma"]);
  assert.equal((await client.searchSource("ganma", request("zh"))).error?.code, "CONTENT_LANGUAGE_UNSUPPORTED");
});

test("complete legacy settings migrate switches and ordering without rewriting stored data", () => {
  const old = { version: 1, sources: [...LEGACY_PROVIDER_IDS].reverse().map(providerId => ({ providerId, enabled: providerId !== "dm5" })) };
  const before = JSON.stringify(old);
  const parsed = parseMangaSourceSettings(old)!;
  assert.deepEqual(parsed.sources.slice(0, 6), old.sources);
  assert.deepEqual(parsed.sources.slice(6), SEARCH_ONLY_PROVIDER_IDS.map(providerId => ({ providerId, enabled: true })));
  const raw = JSON.stringify({ version: 1, order: [...LEGACY_PROVIDER_IDS].reverse(), enabled: { dm5: false } });
  const local = parseSourcePreferences(raw);
  assert.equal(local.status, "ready"); assert.equal(local.value.enabled.dm5, false);
  assert.deepEqual(local.value.order, [...[...LEGACY_PROVIDER_IDS].reverse(), ...SEARCH_ONLY_PROVIDER_IDS]);
  assert.equal(JSON.stringify(old), before);
  const blocked = parsePublicMangaSourceConfig({ ...old, sources: old.sources.map(s => ({ ...s, enabled: false })), policyState: "unavailable", revision: null, nodeState: "unconfigured" })!;
  assert.ok(blocked.sources.every(s => !s.enabled));
  assert.equal(parseMangaSourceSettings({ ...old, sources: old.sources.slice(1) }), null);
});

test("same keyword language versions have independent cache keys and shared work only inside each language", async () => {
  const resolvers = new Map<ContentLanguage, (page: SearchPage) => void>();
  const calls: ContentLanguage[] = [];
  const client = new MangaSearchClient({ adapters: [{ providerId: "mangaplus", search: async r => {
    calls.push(r.contentLanguage!); return new Promise(resolve => resolvers.set(r.contentLanguage!, resolve));
  } }] });
  const english = client.searchSource("mangaplus", request("en")), french = client.searchSource("mangaplus", request("fr")), duplicate = client.searchSource("mangaplus", request("en"));
  await tick(); assert.deepEqual(calls, ["en", "fr"]);
  resolvers.get("en")!(page("mangaplus", request("en"))); resolvers.get("fr")!(page("mangaplus", request("fr")));
  const results = await Promise.all([english, french, duplicate]);
  assert.deepEqual(results.map(r => r.data?.contentLanguage), ["en", "fr", "en"]);
  assert.equal((await client.searchSource("mangaplus", request("fr"))).fromCache, true);
  assert.equal((await client.searchSource("mangaplus", request("en"))).fromCache, true);
  assert.equal(calls.length, 2);
  assert.equal(new Set(["en", "fr", "ru"].map(language => searchCacheKey("mangaplus", request(language as ContentLanguage)))).size, 3);
  assert.equal(searchCacheKey("tuku", { ...request("zh"), contentLanguage: undefined }), searchCacheKey("tuku", request("zh")));
});

test("switching content language cancels old work, resets page chains and rejects late results with the same keyword", async () => {
  let finishOld!: (data: SearchPage) => void, oldSignal!: AbortSignal;
  const calls: SearchRequest[] = [];
  const adapter: MangaAdapter = { providerId: "mangaplus", search: async (r, { signal }) => {
    calls.push(r); if (r.contentLanguage === "en") { oldSignal = signal; return new Promise(resolve => { finishOld = resolve; }); }
    return page("mangaplus", r);
  } };
  let rendered: Partial<Record<ProviderId, SourceSearchResult>> = {};
  const controller = new MangaSearchController(new MangaSearchClient({ adapters: [adapter] }), value => { rendered = value; });
  const oldContext: MangaSearchContext = { keyword: "ONE PIECE", contentLanguage: "en", providers: ["mangaplus"], pages: { mangaplus: 3 } };
  const old = controller.start(oldContext); await tick();
  const changed = switchSearchContentLanguage(oldContext, "fr"); assert.deepEqual(changed.pages, {});
  await controller.start(changed); assert.equal(oldSignal.aborted, true);
  finishOld(page("mangaplus", request("en"))); await old; await tick();
  assert.equal(rendered.mangaplus?.data?.contentLanguage, "fr"); assert.equal(rendered.mangaplus?.displayedPage, 1);
  assert.deepEqual(calls.map(r => [r.contentLanguage, r.pagination]), [["en", { kind: "page", page: 1 }], ["fr", { kind: "page", page: 1 }]]);
});

test("no-source language starts no adapters and mixed source failures keep other Japanese results", async () => {
  const calls: ProviderId[] = [];
  const adapters: MangaAdapter[] = ["tonarinoyj", "ganma"].map(id => ({ providerId: id as ProviderId, search: async r => { calls.push(id as ProviderId); if (id === "ganma") throw new TypeError("private upstream network detail"); return page(id as ProviderId, r); } }));
  let rendered: Partial<Record<ProviderId, SourceSearchResult>> = {};
  const control = new MangaSearchController(new MangaSearchClient({ adapters }), value => { rendered = value; });
  await control.start({ keyword: "作品", contentLanguage: "zh-TW", providers: [...PROVIDER_IDS], pages: {} });
  assert.deepEqual(calls, []); assert.deepEqual(rendered, {});
  await control.start({ keyword: "作品", contentLanguage: "ja", providers: ["tonarinoyj", "ganma", "dongman"], pages: {} });
  assert.deepEqual(calls, ["tonarinoyj", "ganma"]); assert.equal(rendered.tonarinoyj?.state, "success"); assert.equal(rendered.ganma?.state, "access_failed"); assert.equal(rendered.dongman, undefined);
  assert.ok(!JSON.stringify(rendered).includes("private"));
});

test("restoring a history draft clears old failures and pending results until an explicit submission", async () => {
  let finishOld!: (data: SearchPage) => void, oldSignal!: AbortSignal;
  const calls: ContentLanguage[] = [];
  const adapter: MangaAdapter = { providerId: "mangaplus", search: async (r, { signal }) => {
    calls.push(r.contentLanguage!);
    if (calls.length === 1) throw new MangaRequestError("mangaplus", "search", "GEOIP_BLOCKING");
    if (r.contentLanguage === "en") { oldSignal = signal; return new Promise(resolve => { finishOld = resolve; }); }
    return page("mangaplus", r);
  } };
  let rendered: Partial<Record<ProviderId, SourceSearchResult>> = {};
  const control = new MangaSearchController(new MangaSearchClient({ adapters: [adapter] }), value => { rendered = value; });
  const context: MangaSearchContext = { keyword: "ONE PIECE", contentLanguage: "en", providers: ["mangaplus"], pages: {} };
  await control.start(context);
  assert.equal(rendered.mangaplus?.state, "region_unavailable");
  control.clear();
  assert.deepEqual(rendered, {});
  const pending = control.start(context); await tick();
  control.clear();
  assert.equal(oldSignal.aborted, true);
  finishOld(page("mangaplus", request("en"))); await pending; await tick();
  assert.deepEqual(rendered, {});
  assert.deepEqual(calls, ["en", "en"]);
  await control.start({ ...context, contentLanguage: "fr" });
  assert.equal(rendered.mangaplus?.data?.contentLanguage, "fr");
  assert.deepEqual(calls, ["en", "en", "fr"]);
});

test("URL contexts preserve content language, observed page positions and display choices through return links", () => {
  const context: MangaSearchContext = { keyword: "上城 / ?&", contentLanguage: "ja", providers: ["ganma", "ganganonline"], pages: { ganma: 2, ganganonline: 3 } };
  const query = preserveMangaSearchDisplay(searchContextParams(context, "en"), new URLSearchParams("resultView=groups&resultSort=title&resultSources=ganma"));
  assert.deepEqual(parseSearchContext(new URLSearchParams(query), "en"), context);
  const detail = new URL(mangaDetailHref("/manga", { providerId: "dm5", itemId: "/original/", contentLanguage: "zh" }, searchContextParams({ ...context, contentLanguage: "zh", providers: ["dm5"], pages: { dm5: 2 } }, "ja")), "https://search.test");
  assert.equal(detail.searchParams.get("contentLanguage"), "zh"); assert.equal(detail.searchParams.get("pages"), "dm5:2");
  const changed = switchSearchContentLanguage(context, "en"); assert.deepEqual(changed.pages, {}); assert.deepEqual(changed.providers, ["mangaplus"]);
});

test("old Chinese URL and history semantics survive interface languages and new empty entries follow the interface", () => {
  const old = parseSearchContext(new URLSearchParams("q=海贼王&sources=dm5,manhuagui&pages=dm5:2&lang=fr"), "fr");
  assert.equal(old.contentLanguage, "zh"); assert.deepEqual(old.providers, ["dm5", "manhuagui"]); assert.deepEqual(old.pages, { dm5: 2 });
  assert.deepEqual(parseSearchContext(new URLSearchParams("q=海贼王"), "ja").providers, [...LEGACY_PROVIDER_IDS]);
  assert.equal(parseSearchContext(new URLSearchParams("lang=ja"), "ja").contentLanguage, "ja");
  const s = storage(), now = Date.now();
  s.setItem(MANGA_HISTORY_KEY, JSON.stringify({ version: 1, records: [{ category: "manga", keyword: "海贼王", providers: ["dm5"], submittedAt: now }] }));
  const original = s.getItem(MANGA_HISTORY_KEY); const history = readMangaHistory(s, now);
  assert.equal(history.status, "ready"); assert.equal(history.records[0].contentLanguage, "zh");
  assert.equal(mangaHistoryContext(history.records[0])?.contentLanguage, "zh"); assert.equal(s.getItem(MANGA_HISTORY_KEY), original);
});

test("history and browse restoration keep multiple versions of the same work independent", () => {
  const s = storage(), now = Date.now();
  for (const contentLanguage of ["en", "fr", "ru"] as const) assert.equal(saveMangaHistory(s, { keyword: "ONE PIECE", contentLanguage, providers: ["mangaplus"], pages: { mangaplus: 4 } }, now).ok, true);
  const history = readMangaHistory(s, now);
  assert.equal(history.records.length, 3); assert.equal(new Set(history.records.map(mangaHistoryKey)).size, 3);
  for (const record of history.records) { assert.equal(mangaHistoryContext(record)?.contentLanguage, record.contentLanguage); assert.deepEqual(mangaHistoryContext(record)?.pages, {}); }
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: s });
  try {
    const english = page("mangaplus", request("en")).items[0], french = { ...english, contentLanguage: "fr" as const };
    const key = (language: ContentLanguage) => searchBrowseKey("/manga", searchContextParams({ keyword: "ONE PIECE", contentLanguage: language, providers: ["mangaplus"], pages: { mangaplus: 2 } }));
    assert.notEqual(key("en"), key("fr")); rememberBrowse(key("en"), english); rememberBrowse(key("fr"), french);
    assert.equal(browsePosition(key("en"))?.contentLanguage, "en"); assert.equal(browsePosition(key("fr"))?.contentLanguage, "fr");
    assert.notEqual(cardElementId(english), cardElementId(french)); assert.notEqual(displayMemberKey(english), displayMemberKey(french));
    assert.notEqual(itemKey(english), itemKey(french)); assert.notEqual(chapterKey({ ...english, chapterId: "1" }), chapterKey({ ...french, chapterId: "1" }));
    assert.equal(itemKey({ providerId: "dm5", itemId: "old" }), itemKey({ providerId: "dm5", itemId: "old", contentLanguage: "zh" }));
  } finally { if (descriptor) Object.defineProperty(globalThis, "sessionStorage", descriptor); else Reflect.deleteProperty(globalThis, "sessionStorage"); }
});

test("display grouping never merges works across languages or distinct same-source series", () => {
  const english: MangaItem = { ...page("mangaplus", request("en")).items[0], title: "同名" };
  const chinese: MangaItem = { ...english, providerId: "dongman", contentLanguage: "zh" };
  const entries = prepareMangaSearchResults({ mangaplus: { providerId: "mangaplus", state: "success", data: { ...page("mangaplus", request("en")), items: [english] }, fromCache: false }, dongman: { providerId: "dongman", state: "success", data: { ...page("dongman", request("zh")), items: [chinese] }, fromCache: false } });
  assert.deepEqual(mangaGroupCandidates(entries), []); assert.equal(confirmMangaDisplayGroup([english, chinese]), null);
  assert.equal(confirmMangaDisplayGroup([english, { ...english, itemId: "another-series" }]), null);
});

test("v3 carries content language and v2 remains a fixed Chinese legacy compatibility contract", () => {
  for (const contentLanguage of ["en", "fr", "ru"] as const) {
    const payload = nodeSearchPayload("mangaplus", request(contentLanguage)); assert.equal(payload.protocol, MANGA_SEARCH_PROTOCOL); assert.equal(payload.contentLanguage, contentLanguage);
    assert.equal(parseNodeSearchPayload(payload).request.contentLanguage, contentLanguage);
  }
  const legacy = nodeSearchPayload("dm5", { keyword: "海贼王", pagination: { kind: "page", page: 1 } });
  assert.equal(legacy.protocol, MANGA_NODE_PROTOCOL); assert.equal(parseNodeSearchPayload(legacy).request.contentLanguage, undefined);
  assert.equal(nodeSearchPayload("dm5", { ...request("zh"), keyword: "海贼王" }).protocol, MANGA_SEARCH_PROTOCOL);
  for (const payload of [{ ...legacy, contentLanguage: "zh" }, { ...nodeSearchPayload("ganma", request("ja")), protocol: MANGA_NODE_PROTOCOL }, { ...nodeSearchPayload("ganma", request("ja")), contentLanguage: "zh" }, { ...nodeSearchPayload("ganma", request("ja")), contentLanguage: "es" }, { ...nodeSearchPayload("ganma", request("ja")), targetUrl: "https://arbitrary.invalid" }]) assert.throws(() => parseNodeSearchPayload(payload), error => ["INVALID_REQUEST", "CONTENT_LANGUAGE_UNSUPPORTED"].includes(errorCode(error) ?? ""));
});

test("search-only adapters and registration prevent detail, reader, chapter bytes and ZIP even with evidence", async () => {
  assert.deepEqual(createMangaSourceAdapters().map(a => a.providerId), [...LEGACY_PROVIDER_IDS]);
  const adapters = createSearchOnlyMangaAdapters(); assert.deepEqual(adapters.map(a => a.providerId), [...SEARCH_ONLY_PROVIDER_IDS]);
  const now = Date.now(), origin = "https://search.test", diagnostics = new MangaDiagnostics(origin, () => now, 300_000, "restricted_server");
  const store = new MangaSourceSettingsStore(async () => config(), storage); await store.refresh();
  for (const adapter of adapters) {
    for (const method of ["detail", "catalog", "chapterImages", "imageBytes"] as const) assert.equal(adapter[method], undefined);
    assert.equal(adapter.accessPath, "restricted_server");
    for (const operation of OPERATIONS.filter(op => op !== "search")) {
      assert.equal(sourceSupportsOperation(adapter.providerId, operation), false);
      diagnostics.recordEvidence(adapter.providerId, operation, { status: "available", context: "same_origin_browser", accessPath: "restricted_server", origin, observedAt: new Date(now).toISOString(), validUntil: new Date(now + 60_000).toISOString(), completeChapter: true, note: "controlled evidence must not unlock absent functionality" });
      assert.equal(diagnostics.capability(adapter.providerId, operation), "unavailable"); assert.equal(store.denied(adapter.providerId, operation)?.diagnostic.code, "UNAVAILABLE");
    }
    // Unified details can display the actual search metadata and choose a route;
    // they do not add adapter detail/catalog or grant in-site reading capability.
    assert.deepEqual(parseMangaRoute([adapter.providerId, encodeItemId("100")]), { kind: "detail", identity: { providerId: adapter.providerId, itemId: "100" } });
    assert.equal(parseMangaRoute([adapter.providerId, encodeItemId("100"), "read", encodeItemId("1")]), null);
    assert.throws(() => parseSourcePayload({ protocol: MANGA_NODE_PROTOCOL, providerId: adapter.providerId, operation: "detail", itemId: "100" }), error => errorCode(error) === "UNAVAILABLE");
    assert.throws(() => parseImagePayload({ protocol: MANGA_NODE_PROTOCOL, providerId: adapter.providerId, itemId: "100", chapterId: "1", pageIndex: 0, expectedPages: 1 }), error => errorCode(error) === "UNAVAILABLE");
  }
});

test("new content-language and business-error copy is complete in all six interface languages", () => {
  for (const language of LANGUAGE_CODES) {
    assert.ok(Object.values(mangaLanguageCopy[language]).every(value => typeof value === "string" && value.trim()));
    for (const contentLanguage of LANGUAGE_CODES) assert.ok(mangaContentLanguageName(contentLanguage, language).trim());
    const texts = ["GEOIP_BLOCKING", "MAINTENANCE", "UPSTREAM_ERROR", "CONTENT_LANGUAGE_UNSUPPORTED"].map(code => mangaErrorText(new MangaRequestError("mangaplus", "search", code as "GEOIP_BLOCKING").diagnostic, language));
    assert.equal(new Set(texts).size, texts.length); assert.ok(texts.every(text => text.trim()));
    assert.notEqual(mangaStateText("region_unavailable", language), mangaStateText("empty", language));
  }
});

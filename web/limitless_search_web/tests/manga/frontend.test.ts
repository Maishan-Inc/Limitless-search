import assert from "node:assert/strict";
import test from "node:test";
import { MangaSearchClient } from "../../src/lib/manga/client";
import { MangaRequestError } from "../../src/lib/manga/errors";
import { MangaSearchController } from "../../src/lib/manga/search-controller";
import { appendCatalog } from "../../src/lib/manga/catalog-view";
import { decodeItemId, encodeItemId, mangaBasePath, mangaDetailHref, parseSearchContext, searchContextParams } from "../../src/lib/manga/routes";
import type { ChapterCatalog, MangaAdapter, ProviderId, SearchPage, SearchRequest, SourceSearchResult } from "../../src/lib/manga/types";

const response = (id: ProviderId, request: SearchRequest, next: SearchPage["pagination"]["next"] = null): SearchPage => ({ providerId: id, match: "source_search", items: [{ providerId: id, itemId: `/原始/id/${request.keyword}/`, title: request.keyword, sourceUrl: "https://www.tuku.cc/manga-1/" }], pagination: { current: request.pagination, next, hasMore: !!next } });
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test("opaque source identities round-trip UTF-8, slashes and percent signs in one segment", () => {
  for (const itemId of ["/vzsMUsF/", "/comic/43417/", "/作品/a%2Fb/😀?+/#"]) {
    const encoded = encodeItemId(itemId);
    assert.match(encoded, /^[A-Za-z0-9_-]+$/);
    assert.equal(decodeItemId(encoded), itemId);
    assert.equal(mangaDetailHref("/manga", { providerId: "dumanwu", itemId }), `/manga/dumanwu/${encoded}`);
  }
  for (const bad of ["", "a", "@@@@", "Lw==", "_w", "Zh", "x".repeat(8193)]) assert.equal(decodeItemId(bad), null);
});

test("manga routes preserve any existing admin prefix including nested /manga", () => {
  assert.equal(mangaBasePath("/manage"), "/manga");
  assert.equal(mangaBasePath("/manga"), "/comics");
  assert.equal(mangaBasePath("/manga/catalog/admin"), "/comics");
  assert.equal(mangaBasePath("/comics"), "/manga");
  assert.equal(mangaBasePath("/manga-admin"), "/manga");
});

test("search deep links retain query, exact sources and observed page-chain positions", () => {
  const context = { keyword: "中文 / ?&", providers: ["rumanhua", "dumanwu"] as ProviderId[], pages: { rumanhua: 3, dumanwu: 1 } };
  const parsed = parseSearchContext(new URLSearchParams(searchContextParams(context, "fr")));
  assert.equal(parsed.keyword, context.keyword);
  assert.deepEqual(parsed.providers, context.providers);
  assert.deepEqual(parsed.pages, { rumanhua: 3 });
  assert.deepEqual(parseSearchContext(new URLSearchParams("sources=" )).providers, []);
  assert.deepEqual(parseSearchContext(new URLSearchParams("sources=tuku,tuku,unknown&pages=tuku:999,dm5:2")).pages, {});
});

test("controller calls only selected sources; a new query cannot be overwritten by an old adapter", async () => {
  const calls: string[] = [];
  let finishOld: ((page: SearchPage) => void) | undefined;
  const adapter: MangaAdapter = { providerId: "tuku", search: async request => {
    calls.push(request.keyword);
    if (request.keyword === "old") return new Promise(resolve => { finishOld = resolve; });
    return response("tuku", request);
  } };
  let rendered: Partial<Record<ProviderId, SourceSearchResult>> = {};
  const controller = new MangaSearchController(new MangaSearchClient({ adapters: [adapter] }), result => { rendered = result; });
  const old = controller.start({ keyword: "old", providers: ["tuku"], pages: {} });
  await tick();
  await controller.start({ keyword: "new", providers: ["tuku"], pages: {} });
  finishOld!(response("tuku", { keyword: "old", pagination: { kind: "page", page: 1 } }));
  await old;
  await tick();
  assert.deepEqual(calls, ["old", "new"]);
  assert.equal(rendered.tuku?.data?.items[0].title, "new");
  assert.equal(rendered.dm5, undefined);
});

test("refresh pagination follows the actual returned cursor, without guessing a URL", async () => {
  const calls: SearchRequest[] = [];
  const cursor = "https://www.rumanhua.org/search/海/2";
  const adapter: MangaAdapter = { providerId: "rumanhua", search: async request => {
    calls.push(request);
    return response("rumanhua", request, request.pagination.kind === "page" ? { kind: "cursor", cursor } : null);
  } };
  let rendered: Partial<Record<ProviderId, SourceSearchResult>> = {};
  const controller = new MangaSearchController(new MangaSearchClient({ adapters: [adapter] }), result => { rendered = result; });
  await controller.start({ keyword: "海", providers: ["rumanhua"], pages: { rumanhua: 2 } });
  assert.deepEqual(calls.map(c => c.pagination), [{ kind: "page", page: 1 }, { kind: "cursor", cursor }]);
  assert.equal(rendered.rumanhua?.data?.pagination.current.kind, "cursor");
});

test("source pagination and retry preserve other sources and expose a real HTTP404", async () => {
  let dm5Calls = 0;
  let blocked = true;
  const adapters: MangaAdapter[] = [
    { providerId: "dm5", search: async request => { dm5Calls++; return response("dm5", request); } },
    { providerId: "manhuagui", search: async request => {
      if (request.pagination.kind === "cursor" && blocked) throw new MangaRequestError("manhuagui", "search", "HTTP_ERROR", { httpStatus: 404 });
      return response("manhuagui", request, request.pagination.kind === "page" ? { kind: "cursor", cursor: "https://www.manhuagui.com/s/x_p2.html" } : null);
    } },
  ];
  let rendered: Partial<Record<ProviderId, SourceSearchResult>> = {};
  const controller = new MangaSearchController(new MangaSearchClient({ adapters }), result => { rendered = result; });
  await controller.start({ keyword: "x", providers: ["dm5", "manhuagui"], pages: {} });
  const dm5 = structuredClone(rendered.dm5);
  await controller.load("manhuagui", 2);
  assert.equal(rendered.manhuagui?.displayedPage, 1);
  assert.equal(rendered.manhuagui?.error?.httpStatus, 404);
  assert.equal(rendered.manhuagui?.state, "access_failed");
  assert.ok(rendered.manhuagui?.data?.items.length);
  assert.deepEqual(rendered.dm5, dm5);
  blocked = false;
  await controller.load("manhuagui");
  assert.equal(rendered.manhuagui?.displayedPage, 2);
  assert.equal(rendered.manhuagui?.state, "success");
  assert.equal(dm5Calls, 1);
});

test("cancelled source callbacks cannot publish results and empty does not mean failure", async () => {
  let finish: ((page: SearchPage) => void) | undefined;
  let rendered: Partial<Record<ProviderId, SourceSearchResult>> = {};
  const adapter: MangaAdapter = { providerId: "tuku", search: async request => request.keyword === "empty" ? { ...response("tuku", request), items: [] } : new Promise(resolve => { finish = resolve; }) };
  const controller = new MangaSearchController(new MangaSearchClient({ adapters: [adapter] }), result => { rendered = result; });
  const pending = controller.start({ keyword: "slow", providers: ["tuku"], pages: {} });
  await tick(); controller.cancel();
  finish!(response("tuku", { keyword: "slow", pagination: { kind: "page", page: 1 } }));
  await pending; await tick();
  assert.equal(rendered.tuku?.state, "cancelled");
  assert.equal(rendered.tuku?.data, undefined);
  await controller.start({ keyword: "empty", providers: ["tuku"], pages: {} });
  assert.equal(rendered.tuku?.state, "empty");
  assert.equal(rendered.tuku?.error, undefined);
});

test("Dumanwu invalid length gives an explicit error and performs no request or truncation", async () => {
  const keywords: string[] = [];
  let rendered: Partial<Record<ProviderId, SourceSearchResult>> = {};
  const adapter: MangaAdapter = { providerId: "dumanwu", search: async request => { keywords.push(request.keyword); return response("dumanwu", request); } };
  const controller = new MangaSearchController(new MangaSearchClient({ adapters: [adapter] }), result => { rendered = result; });
  for (const keyword of ["海", "1234567890123"]) {
    await controller.start({ keyword, providers: ["dumanwu"], pages: {} });
    assert.equal(rendered.dumanwu?.error?.code, "INVALID_KEYWORD_LENGTH");
  }
  assert.deepEqual(keywords, []);
  await controller.start({ keyword: "😊", providers: ["dumanwu"], pages: {} });
  assert.deepEqual(keywords, ["😊"]); // The source contract counts UTF-16 units.
});

test("unknown next page is explicit and cannot fabricate a restored page", async () => {
  let rendered: Partial<Record<ProviderId, SourceSearchResult>> = {};
  const adapter: MangaAdapter = { providerId: "tuku", search: async request => ({ ...response("tuku", request), pagination: { current: request.pagination, next: null, hasMore: "unknown" } }) };
  const controller = new MangaSearchController(new MangaSearchClient({ adapters: [adapter] }), result => { rendered = result; });
  await controller.start({ keyword: "a", providers: ["tuku"], pages: { tuku: 2 } });
  assert.equal(rendered.tuku?.error?.code, "UNAVAILABLE");
  assert.equal(rendered.tuku?.data, undefined);
});

test("catalog pages preserve source section meanings, original chapter IDs and order", () => {
  const item = { providerId: "tuku" as const, itemId: "/manga-1/" };
  const chapter = (id: string) => ({ ...item, chapterId: id, title: id, sourceUrl: "https://www.tuku.cc" + id, sourceOrder: 0, sectionId: "main", kind: "main" as const, access: "public" as const });
  const first: ChapterCatalog = { ...item, sections: [{ sectionId: "main", title: "正篇", kind: "main", chapters: [chapter("/第10章/"), chapter("/第2章/")] }], pagination: { current: { kind: "page", page: 1 }, next: { kind: "page", page: 2 }, hasMore: true }, completeness: "partial" };
  const next: ChapterCatalog = { ...first, sections: [{ ...first.sections[0], chapters: [chapter("/第2章/"), chapter("/第1章/")] }, { sectionId: "extra", title: "番外", kind: "extra", chapters: [{ ...chapter("/番外/"), sectionId: "extra", kind: "extra" }] }], completeness: "complete" };
  const result = appendCatalog(first, next);
  assert.deepEqual(result.sections[0].chapters.map(c => c.chapterId), ["/第10章/", "/第2章/", "/第1章/"]);
  assert.equal(result.sections[1].kind, "extra");
  assert.equal(first.sections[0].chapters.length, 2);
  assert.throws(() => appendCatalog(first, { ...next, providerId: "dm5" }), /identity mismatch/);
});

test('same-query restart cannot inherit an aborted in-flight result', async () => {
  let calls = 0;
  const adapter: MangaAdapter = { providerId: 'tuku', search: async request => { calls++; if (calls === 1) return new Promise(() => {}); return response('tuku', request); } };
  let rendered: Partial<Record<ProviderId, SourceSearchResult>> = {};
  const controller = new MangaSearchController(new MangaSearchClient({ adapters: [adapter] }), result => { rendered = result; });
  const context = { keyword: 'repeat', providers: ['tuku'] as ProviderId[], pages: {} };
  const first = controller.start(context);
  await tick();
  await controller.start(context);
  await first;
  assert.equal(rendered.tuku?.state, 'success');
  assert.equal(calls, 2);
});

test('original source metadata survives detail deep links without becoming the item identity', () => {
  const href = mangaDetailHref('/manga', { providerId: 'manben', itemId: '/mh-work/', sourceId: 'original/123' } as { providerId: 'manben'; itemId: string; sourceId: string }, 'q=x&sources=manben');
  const url = new URL(href, 'https://example.test');
  assert.equal(url.searchParams.get('sid'), 'original/123');
  assert.equal(decodeItemId(url.pathname.split('/').at(-1)!), '/mh-work/');
});

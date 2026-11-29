import assert from "node:assert/strict";
import test from "node:test";
import { MangaRequestError } from "../../src/lib/manga/errors";
import { collectMangaSearch, MANGA_SEARCH_ALL_PROTOCOL, parseMangaFullSearchRequest, validateMangaFullSearchResponse, type MangaFullSearchResult } from "../../src/lib/manga/search-all";
import { createMangaFullSearchGateway } from "../../src/lib/manga/search-all-server";
import { createUnifiedMangaSearchAdapters } from "../../src/lib/manga/search-all-transport";
import { prepareMangaSearchResults } from "../../src/lib/manga/search-view";
import { mangaWorkContext, mangaWorkTitleKey, parseMangaWorkMembers, unifiedMangaWorks } from "../../src/lib/manga/unified-work";
import { mangaLineName } from "../../src/lib/manga/line-name";
import { defaultMangaSources, parseMangaSourceSettings } from "../../src/lib/manga/source-settings";
import { validMangaLogRetention } from "../../src/lib/manga/search-log-settings";
import { MANGA_SOURCES } from "../../src/lib/manga/sources";
import type { MangaItem, PageRequest, ProviderId, SearchPage, SearchRequest, SourceSearchResult } from "../../src/lib/manga/types";

const request: SearchRequest = { keyword: "漫画", contentLanguage: "zh", pagination: { kind: "page", page: 1 } };
const item = (providerId: ProviderId, title: string, itemId = "/work/", extra: Partial<MangaItem> = {}): MangaItem => ({ providerId, itemId, title, sourceUrl: MANGA_SOURCES.find(source => source.id === providerId)!.origin + itemId, contentLanguage: "zh", ...extra });
const page = (providerId: ProviderId, items: MangaItem[], current: PageRequest = request.pagination, next: PageRequest | null = null): SearchPage => ({ providerId, contentLanguage: "zh", match: "source_search", items, pagination: { current, next, hasMore: !!next } });
function entries(items: MangaItem[]) {
  const results: Partial<Record<ProviderId, SourceSearchResult>> = {};
  for (const work of items) {
    const old = results[work.providerId]?.data?.items ?? [];
    results[work.providerId] = { providerId: work.providerId, fromCache: false, state: "success", data: page(work.providerId, [...old, work]) };
  }
  return prepareMangaSearchResults(results);
}
test("all search pages are gathered in observed order, deduplicated by original identity", async () => {
  const calls: PageRequest[] = [];
  const a = item("tuku", "第一部", "/a/"), b = item("tuku", "第二部", "/b/"), c = item("tuku", "第三部", "/c/");
  const result = await collectMangaSearch("tuku", request, new AbortController().signal, async input => {
    calls.push(input.pagination);
    if (calls.length === 1) return page("tuku", [a], input.pagination, { kind: "cursor", cursor: "https://www.tuku.cc/observed-2" });
    if (calls.length === 2) return page("tuku", [a, b], input.pagination, { kind: "cursor", cursor: "https://www.tuku.cc/observed-3" });
    return page("tuku", [c], input.pagination);
  });
  assert.equal(result.pages, 3); assert.equal(result.state, "success"); assert.deepEqual(result.data?.items, [a, b, c]);
  assert.equal(result.data?.pagination.next, null); assert.equal(result.data?.pagination.hasMore, false);
  assert.equal(calls[1].kind, "cursor");
});
test("a failed later page retains all returned titles and a server diagnostic", async () => {
  let calls = 0;
  const a = item("tuku", "已读取", "/a/");
  const result = await collectMangaSearch("tuku", request, new AbortController().signal, async input => {
    if (calls++) throw new MangaRequestError("tuku", "search", "HTTP_ERROR", { httpStatus: 404 });
    return page("tuku", [a], input.pagination, { kind: "page", page: 2 });
  });
  assert.equal(result.state, "partial"); assert.equal(result.pages, 1); assert.equal(result.error?.httpStatus, 404); assert.deepEqual(result.data?.items, [a]); assert.equal(result.data?.pagination.hasMore, "unknown");
});
test("repeated cursors stop without loops or losing earlier data", async () => {
  const next: PageRequest = { kind: "cursor", cursor: "observed" };
  const result = await collectMangaSearch("tuku", request, new AbortController().signal, async input => page("tuku", [item("tuku", "漫画")], input.pagination, next));
  assert.equal(result.pages, 2); assert.equal(result.state, "partial"); assert.equal(result.error?.code, "UNAVAILABLE");
});
test("long Slime titles use an explicit short query for the length-limited route and retain the original query", async () => {
  const keyword = "关于我转生变成史莱姆这档事";
  const result = await collectMangaSearch("dumanwu", { ...request, keyword }, new AbortController().signal, async input => {
    assert.equal(input.keyword, "史莱姆"); return page("dumanwu", [item("dumanwu", keyword)]);
  });
  assert.equal(result.keyword, keyword); assert.equal(result.searchedKeyword, "史莱姆");
});
test("an empty full-title query retries the explicit alias but never turns errors into empty successes", async () => {
  const queries: string[] = [];
  const result = await collectMangaSearch("dm5", { ...request, keyword: "关于我转生变成史莱姆这档事" }, new AbortController().signal, async input => {
    queries.push(input.keyword); return page("dm5", input.keyword === "史莱姆" ? [item("dm5", "关于我转生变成史莱姆这档事")] : []);
  });
  assert.deepEqual(queries, ["关于我转生变成史莱姆这档事", "史莱姆"]); assert.equal(result.state, "success");
  const failed = await collectMangaSearch("dm5", request, new AbortController().signal, async () => { throw new MangaRequestError("dm5", "search", "ACCESS_FAILED"); });
  assert.equal(failed.state, "access_failed"); assert.equal(failed.data, undefined);
});
test("title aliases unify routes while side stories, edition qualifiers and conflicting authors stay separate", () => {
  const a = item("tuku", "关于我转生变成史莱姆这档事", "/a/", { authors: ["川上泰树", "伏濑"] });
  const b = item("dm5", "關於我轉生成史萊姆這檔事", "/b/", { authors: ["川上泰樹 / 伏瀨"], coverUrl: "https://images.example.test/real-cover.jpg" });
  const side = item("manhuagui", "转生史莱姆日记", "/side/"), other = item("manben", "关于我转生变成史莱姆这档事", "/other/", { authors: ["不同作者"] });
  const works = unifiedMangaWorks(entries([side, a, other, b]), a.title);
  assert.equal(works.length, 3); assert.equal(works[0].items.length, 2); assert.equal(works[0].coverUrl, b.coverUrl);
  assert.deepEqual(works[0].items.map(work => work.itemId), ["/a/", "/b/"]);
  const duplicate = item("tuku", a.title, "/edition/");
  const duplicated = unifiedMangaWorks(entries([a, duplicate, b]), a.title);
  assert.equal(duplicated.length, 1); assert.equal(duplicated[0].items.length, 3);
  assert.equal(unifiedMangaWorks(entries([a, { ...duplicate, title: a.title + " 特装版" }, b]), a.title).length, 2);
  assert.notEqual(mangaWorkTitleKey(a.title), mangaWorkTitleKey(side.title));
});
test("cover-bearing titles precede coverless related results, and exact matches remain first", () => {
  const noCover = item("tuku", "其他作品", "/a/"), cover = item("dm5", "其他作品番外", "/b/", { coverUrl: "https://images.example.test/cover.jpg" });
  assert.deepEqual(unifiedMangaWorks(entries([noCover, cover]), "无匹配"), []);
  assert.equal(unifiedMangaWorks(entries([noCover, cover]), "其他")[0].primary.itemId, "/b/");
  assert.equal(unifiedMangaWorks(entries([noCover, cover]), "其他作品")[0].primary.itemId, "/a/");
});
test("all reader sorts keep full title variants and named side stories and exclude loose source suggestions", () => {
  const keyword = "關於我轉生變成史萊姆這檔事";
  const main = item("tuku", "关于我转生后成为史莱姆的那件事", "/main/");
  const edition = item("dm5", "关于我转生成为史莱姆的那件事-轻小说", "/novel/");
  const diary = item("dumanwu", "转生史莱姆日记", "/diary/");
  const noise = ["史莱姆综合征", "贤者转生史莱姆与养女开始全新生活", "旋转寿司"].map((title, n) => item("manben", title, "/noise" + n, { summary: keyword }));
  const found = entries([main, edition, diary, ...noise]);
  for (const sort of ["relevance", "title", "updated"] as const) {
    assert.deepEqual(unifiedMangaWorks(found, keyword, sort).map(w => w.title).sort(), [main.title, edition.title, diary.title].sort());
  }
  assert.equal(unifiedMangaWorks(found, keyword)[0].title, main.title);
  assert.ok(unifiedMangaWorks(found, "史莱姆").some(w => w.title === noise[0].title));
});
test("ordinary title fragments and source-provided authors remain searchable across languages", () => {
  const found = entries([item("tuku", "鋼之鍊金術師", "/work/", { authors: ["荒川弘"] }), item("dm5", "别的漫画")]);
  assert.deepEqual(unifiedMangaWorks(found, "金术师").map(w => w.title), ["鋼之鍊金術師"]);
  assert.deepEqual(unifiedMangaWorks(found, "荒川弘").map(w => w.title), ["鋼之鍊金術師"]);
  const english = entries([item("mangaplus", "ONE PIECE", "/1/", { contentLanguage: "en" }), item("mangaplus", "Other", "/2/", { contentLanguage: "en", authors: ["Ｏｎｅ"] })]);
  assert.deepEqual(unifiedMangaWorks(english, "one").map(w => w.title), ["ONE PIECE", "Other"]);
});
test("route context carries original member identities through refresh and rejects malformed entries", () => {
  const a = item("tuku", "同名", "/原始/ID%2F/🌊", { sourceId: "编号" }), b = item("dm5", "同名", "/b/");
  const work = unifiedMangaWorks(entries([a, b]), "同名")[0];
  const context = new URLSearchParams(mangaWorkContext(work, "q=同名&resultSort=updated"));
  assert.deepEqual(parseMangaWorkMembers(context.get("work")), work.items.map(({ providerId, itemId, sourceId, contentLanguage }) => ({ providerId, itemId, ...(sourceId ? { sourceId } : {}), ...(contentLanguage ? { contentLanguage } : {}) })));
  assert.equal(context.get("q"), "同名"); assert.equal(context.get("resultSort"), "updated");
  assert.deepEqual(parseMangaWorkMembers("bad=="), []);
});
test("public names are validated and defaults do not expose the original source", () => {
  const settings = defaultMangaSources(); settings.sources[0].publicName = "学校一线";
  assert.equal(parseMangaSourceSettings(settings)?.sources[0].publicName, "学校一线");
  assert.equal(mangaLineName("tuku", settings.sources, "zh"), "学校一线"); assert.equal(mangaLineName("dm5", [], "zh"), "线路 2");
  settings.sources[0].publicName = "bad\nname"; assert.equal(parseMangaSourceSettings(settings), null);
  for (const value of [0, 366, "7", 1.5, NaN, null]) assert.equal(validMangaLogRetention(value), false);
  assert.equal(validMangaLogRetention(7), true);
});
const gatewayRequest = (keyword = "漫画", origin = "https://search.test", searchId = "8e078f1c-d061-4c7e-b4b2-ea0fabbec343") => new Request("https://search.test/api/manga/search-all", { method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "X-Manga-Search-Id": searchId }, body: JSON.stringify({ protocol: MANGA_SEARCH_ALL_PROTOCOL, providerId: "tuku", contentLanguage: "zh", keyword }) });
test("gateway logs actual parsed results, empty outcomes and failures under the shared search ID", async () => {
  const logs: { searchId: string; result: MangaFullSearchResult }[] = [];
  const gateway = createMangaFullSearchGateway({ record: async (searchId, result) => { logs.push({ searchId, result }); }, search: async (id, input) => {
    if (input.keyword === "failure") throw new MangaRequestError(id, "search", "PARSE_FAILED");
    return page(id, input.keyword === "empty" ? [] : [item(id, input.keyword)]);
  } });
  for (const keyword of ["漫画", "empty", "failure"]) assert.equal((await gateway(gatewayRequest(keyword))).status, 200);
  assert.deepEqual(logs.map(log => log.result.state), ["success", "empty", "parse_failed"]);
  assert.equal(logs[0].result.data?.items[0].title, "漫画"); assert.equal(logs[2].result.error?.code, "PARSE_FAILED");
  assert.ok(logs.every(log => log.searchId === "8e078f1c-d061-4c7e-b4b2-ea0fabbec343"));
});
test("short fallback and noisy full-title searches expose only original-query matches, including on later pages", async () => {
  const keyword = "关于我转生变成史莱姆这档事";
  const main = item("tuku", "关于我转生后成为史莱姆的那件事", "/main/");
  const noisy = item("tuku", "史莱姆综合征", "/noise/");
  let logged: MangaFullSearchResult | undefined;
  const gateway = createMangaFullSearchGateway({
    record: async (_, result) => { logged = result; },
    search: async (id, input) => {
      if (input.keyword !== "史莱姆") return page(id, [noisy]);
      if (input.pagination.kind === "page" && input.pagination.page === 1) return page(id, [noisy], input.pagination, { kind: "page", page: 2 });
      return page(id, [main], input.pagination);
    },
  });
  const { result } = await (await gateway(gatewayRequest(keyword))).json();
  assert.equal(result.searchedKeyword, "史莱姆");
  assert.deepEqual(result.data.items, [main]);
  assert.equal(result.data.pagination.totalItems, 1);
  assert.equal(result.pages, 3);
  assert.deepEqual(logged?.data?.items, [noisy, main]);
  const unmatched = await (await gateway(gatewayRequest("完全不同的作品"))).json();
  assert.equal(unmatched.result.state, "empty");
  assert.equal(unmatched.result.data.pagination.totalItems, 0);
  assert.deepEqual(unmatched.result.data.items, []);
});
test("disabled sources are logged and never searched, and foreign-origin requests are rejected", async () => {
  let calls = 0, logged: MangaFullSearchResult | undefined;
  const gateway = createMangaFullSearchGateway({ permission: async () => "source_disabled", record: async (_, result) => { logged = result; }, search: async id => { calls++; return page(id, []); } });
  assert.equal((await gateway(gatewayRequest())).status, 200); assert.equal(calls, 0); assert.equal(logged?.error?.code, "SOURCE_DISABLED");
  assert.equal((await gateway(gatewayRequest("漫画", "https://foreign.test"))).status, 403);
});
test("the complete search deadline also bounds adapters and permission reads that ignore abort", async () => {
  const gateway = createMangaFullSearchGateway({ timeoutMs: 10, search: () => new Promise(() => {}) });
  const result = await (await gateway(gatewayRequest())).json(); assert.equal(result.result.error.code, "TIMEOUT");
  const permission = createMangaFullSearchGateway({ timeoutMs: 10, permission: () => new Promise(() => {}), search: async id => page(id, []) });
  const denied = await (await permission(gatewayRequest())).json(); assert.equal(denied.result.error.code, "TIMEOUT");
});
test("public transport retains partial data, validates source identities and refuses arbitrary request fields", async () => {
  const result = await collectMangaSearch("tuku", request, new AbortController().signal, async () => page("tuku", [item("tuku", "漫画")]));
  const payload = { protocol: MANGA_SEARCH_ALL_PROTOCOL, result };
  assert.equal(validateMangaFullSearchResponse(payload, "tuku", request).result.data?.items.length, 1);
  const adapters = createUnifiedMangaSearchAdapters(async () => Response.json(payload));
  const data = await adapters[0].search(request, { signal: new AbortController().signal }); assert.equal(data.items.length, 1);
  const forged = structuredClone(payload); forged.result.data!.items = [{ ...item("tuku", "伪造"), sourceUrl: "https://foreign.test/a" }];
  assert.throws(() => validateMangaFullSearchResponse(forged, "tuku", request));
  assert.throws(() => parseMangaFullSearchRequest({ protocol: MANGA_SEARCH_ALL_PROTOCOL, providerId: "tuku", keyword: "漫画", contentLanguage: "zh", url: "https://arbitrary.test" }));
});

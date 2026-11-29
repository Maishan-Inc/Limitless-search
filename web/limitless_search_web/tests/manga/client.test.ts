import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { MangaSearchClient, MangaDiagnostics, SearchCache, searchCacheKey, MangaRequestError, type MangaAdapter, type ProviderId, type SearchPage, type SearchRequest } from "../../src/lib/manga";

const request = (keyword = "测试", page = 1): SearchRequest => ({ keyword, pagination: { kind: "page", page } });
const page = (providerId: ProviderId, title = "真实受控响应"): SearchPage => ({ providerId, items: [{ providerId, itemId: "1", title, sourceUrl: "https://www.tuku.cc/manga-1/" }], pagination: { current: { kind: "page", page: 1 }, next: null, hasMore: false }, match: "source_search" });
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

test("global concurrency is bounded and cancelled queue entries never start", async () => {
  let active = 0, peak = 0;
  const started: string[] = [];
  const gate = deferred<void>();
  const adapter: MangaAdapter = { providerId: "tuku", async search(r) { active++; peak = Math.max(active, peak); started.push(r.keyword); await gate.promise; active--; return page("tuku"); } };
  const client = new MangaSearchClient({ adapters: [adapter], concurrency: 2 });
  const abort = new AbortController();
  const promises = [client.searchSource("tuku", request("一")), client.searchSource("tuku", request("二")), client.searchSource("tuku", request("三"), abort.signal), client.searchSource("tuku", request("四"))];
  await delay(0); abort.abort(); gate.resolve();
  const result = await Promise.all(promises);
  assert.equal(peak, 2); assert.deepEqual(started, ["一", "二", "四"]); assert.equal(result[2].state, "cancelled");
});

test("duplicate subscribers share work; cancelling one does not cancel another", async () => {
  const gate = deferred<SearchPage>(); let calls = 0; let upstream!: AbortSignal;
  const client = new MangaSearchClient({ adapters: [{ providerId: "tuku", search: async (_, c) => { calls++; upstream = c.signal; return gate.promise; } }] });
  const one = new AbortController(), two = new AbortController();
  const a = client.searchSource("tuku", request(), one.signal), b = client.searchSource("tuku", request(), two.signal);
  await delay(0); one.abort(); assert.equal((await a).state, "cancelled"); assert.equal(upstream.aborted, false);
  gate.resolve(page("tuku")); assert.equal((await b).state, "success"); assert.equal(calls, 1);
});

test("last subscriber cancellation aborts transport and permits a fresh identical request", async () => {
  let calls = 0; const signals: AbortSignal[] = [];
  const client = new MangaSearchClient({ adapters: [{ providerId: "tuku", async search(_, c) { signals.push(c.signal); calls++; if (calls === 1) return new Promise(() => {}); return page("tuku"); } }] });
  const abort = new AbortController(); const a = client.searchSource("tuku", request(), abort.signal);
  await delay(0); abort.abort(); assert.equal((await a).state, "cancelled"); assert.equal(signals[0].aborted, true);
  assert.equal((await client.searchSource("tuku", request())).state, "success"); assert.equal(calls, 2);
});

test("timeout covers adapters that ignore cancellation and releases scheduler capacity", async () => {
  const signals: AbortSignal[] = [];
  const client = new MangaSearchClient({ concurrency: 1, timeoutMs: 20, adapters: [{ providerId: "tuku", search: (_, c) => { signals.push(c.signal); return new Promise(() => {}); } }, { providerId: "dm5", search: async () => page("dm5") }] });
  assert.equal((await client.searchSource("tuku", request())).state, "timeout"); assert.equal(signals[0].aborted, true);
  assert.equal((await client.searchSource("dm5", request())).state, "success");
});

test("search sequence blocks late old results including uncancellable adapters", async () => {
  const old = deferred<SearchPage>(); const updates: string[] = [];
  const client = new MangaSearchClient({ adapters: [{ providerId: "tuku", search: r => r.keyword === "旧" ? old.promise : Promise.resolve(page("tuku", "新")) }] });
  const session = client.createSession();
  const first = session.search(["tuku"], request("旧"), s => { if (s.sources.tuku?.data) updates.push(s.sources.tuku.data.items[0].title); });
  await delay(0);
  const second = session.search(["tuku"], request("新"), s => { if (s.sources.tuku?.data) updates.push(s.sources.tuku.data.items[0].title); });
  await second.done; old.resolve(page("tuku", "旧")); await first.done; await delay(0);
  assert.deepEqual(updates, ["新"]); assert.ok(second.sequence > first.sequence);
});

test("single-source failures preserve other results and errors are never fake empty/cache hits", async () => {
  let calls = 0;
  const client = new MangaSearchClient({ adapters: [{ providerId: "tuku", search: async () => page("tuku") }, { providerId: "dm5", search: async () => { calls++; throw new Error("Cookie: secret; internal stack"); } }] });
  const result = await client.createSession().search(["tuku", "dm5"], request()).done;
  assert.equal(result.state, "partial"); assert.equal(result.sources.tuku?.data?.items.length, 1);
  assert.equal(result.sources.dm5?.state, "access_failed"); assert.equal(result.sources.dm5?.data, undefined);
  assert.ok(!JSON.stringify(result).includes("secret")); await client.searchSource("dm5", request()); assert.equal(calls, 2);
});

test("cache isolates provider, keyword, page, cursor, page size and filters; parameter order is stable", () => {
  const base = request();
  const keys = [searchCacheKey("tuku", base), searchCacheKey("dm5", base), searchCacheKey("tuku", request("另一个")), searchCacheKey("tuku", request("测试", 2)), searchCacheKey("tuku", { ...base, pagination: { kind: "cursor", cursor: "1" } }), searchCacheKey("tuku", { ...base, pagination: { kind: "page", page: 1, pageSize: 20 } }), searchCacheKey("tuku", { ...base, parameters: { language: 1 } })];
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(searchCacheKey("tuku", { ...base, parameters: { language: 1, sort: "asc" } }), searchCacheKey("tuku", { ...base, parameters: { sort: "asc", language: 1 } }));
});

test("cache TTL, LRU eviction, copy isolation and partial-result exclusion", () => {
  let now = 0; const cache = new SearchCache(100, 2, () => now);
  cache.set("a", page("tuku")); cache.set("b", page("dm5"));
  const copy = cache.get("a")!; copy.items[0].title = "mutated";
  cache.set("c", page("manben")); assert.equal(cache.get("b"), undefined); assert.notEqual(cache.get("a")?.items[0].title, "mutated");
  cache.set("partial", { ...page("tuku"), warnings: [new MangaRequestError("tuku", "search", "PARSE_FAILED").diagnostic] }); assert.equal(cache.get("partial"), undefined);
  now = 100; assert.equal(cache.get("a"), undefined);
});

test("cache hits avoid work, empty is explicit, unconfigured sources remain unconfigured", async () => {
  let calls = 0; const client = new MangaSearchClient({ adapters: [{ providerId: "tuku", async search() { calls++; return { ...page("tuku"), items: [] }; } }] });
  assert.equal((await client.searchSource("tuku", request())).state, "empty");
  assert.equal((await client.searchSource("tuku", request())).fromCache, true); assert.equal(calls, 1);
  assert.equal((await client.searchSource("dm5", request())).state, "unconfigured");
});

test("structured rate limits, malformed adapter results and pre-cancelled calls", async () => {
  let calls = 0; const client = new MangaSearchClient({ adapters: [{ providerId: "tuku", async search() { calls++; throw new MangaRequestError("tuku", "search", "RATE_LIMITED", { httpStatus: 429, retryAfterMs: 1000 }); } }, { providerId: "dm5", search: async () => page("tuku") }] });
  const rate = await client.searchSource("tuku", request()); assert.equal(rate.state, "rate_limited"); assert.equal(rate.error?.retryAfterMs, 1000);
  assert.equal((await client.searchSource("dm5", request())).state, "parse_failed");
  const abort = new AbortController(); abort.abort(); assert.equal((await client.searchSource("tuku", request(), abort.signal)).state, "cancelled"); assert.equal(calls, 1);
});

test("cached results preserve original fetch time and diagnostics reject older attempt completions", async () => {
  let now = 1000;
  const diagnostics = new MangaDiagnostics("https://test.example", () => now);
  const client = new MangaSearchClient({ now: () => now, diagnostics, adapters: [{ providerId: "tuku", search: async () => page("tuku") }] });
  const first = await client.searchSource("tuku", request()); now = 2000;
  const cached = await client.searchSource("tuku", request());
  assert.equal(cached.completedAt, first.completedAt);
  const old = diagnostics.begin("tuku", "search"), current = diagnostics.begin("tuku", "search");
  diagnostics.record("tuku", "search", "success", undefined, current);
  diagnostics.record("tuku", "search", "cancelled", undefined, old);
  assert.equal(diagnostics.get("tuku", "search").state, "success");
});

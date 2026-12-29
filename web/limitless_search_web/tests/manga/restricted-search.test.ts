import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRestrictedMangaSearchBackend, createRestrictedMangaSearchGateway, GANGAN_INDEX_TTL_MS, MANGA_PLUS_INDEX_TTL_MS } from "../../src/lib/manga/restricted-search-server";
import { createRestrictedMangaSearchTransport, createSearchOnlyMangaAdapters } from "../../src/lib/manga/search-transport";
import { MangaSearchClient } from "../../src/lib/manga/client";
import { MangaRequestError } from "../../src/lib/manga/errors";
import { validateMangaSearchResponse } from "../../src/lib/manga/search-protocol";
import { MANGA_DOCUMENT_LIMIT, MANGA_SEARCH_PROTOCOL, MANGA_NODE_PROTOCOL, nodeSearchPayload, validateSearchDocument } from "../../src/lib/manga/node-protocol";
import { createMangaNodeGateway } from "../../src/lib/manga/node-server";
import { createMangaNodeTransport } from "../../src/lib/manga/node-transport";
import { buildSearchRequest } from "../../src/lib/manga/sources";
import { MangaIndexCache } from "../../src/lib/manga/index-cache";
import { parseDongmanSearch } from "../../src/lib/manga/providers/dongman";
import { parseGanmaSearch } from "../../src/lib/manga/providers/ganma";
import type { ContentLanguage, MangaItem, SearchOnlyProviderId, SearchRequest } from "../../src/lib/manga/types";

const fixtures = resolve("tests/manga/fixtures/multilingual");
const sample = (file: string) => readFileSync(resolve(fixtures, file), "utf8");
const req = (keyword: string, contentLanguage: ContentLanguage): SearchRequest => ({ keyword, contentLanguage, pagination: { kind: "page", page: 1 } });
const signal = () => new AbortController().signal;
const origin = "https://search.example.test";
const errorCode = (error: unknown) => error instanceof MangaRequestError ? error.diagnostic.code : undefined;
const browserRequest = (body: unknown, options: RequestInit = {}) => new Request(`${origin}/api/manga/search`, { method: "POST", body: JSON.stringify(body), ...options, headers: { Origin: origin, "Content-Type": "application/json", ...Object.fromEntries(new Headers(options.headers)) } });
const html = (body: string, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test("restricted backend requests the fixed official domains without caller cookies or arbitrary target headers", async () => {
  const cases: [SearchOnlyProviderId, ContentLanguage, string, string][] = [["dongman", "zh", "女儿", "dongman-positive.html"], ["tonarinoyj", "ja", "ワンパンマン", "tonarinoyj-positive.html"], ["ganganonline", "ja", "上城", "ganganonline-index.html"], ["ganma", "ja", "おうち彼氏", "ganma-positive.html"]];
  for (const [id, language, keyword, file] of cases) {
    const outbound: typeof fetch = async (target, init) => {
      assert.equal(String(target), buildSearchRequest(id, req(keyword, language)).url);
      assert.equal(init?.method, "GET"); assert.equal(init?.redirect, "manual"); assert.equal(init?.credentials, "omit"); assert.equal(init?.cache, "no-store");
      const headers = new Headers(init?.headers); assert.equal(headers.has("Cookie"), false); assert.equal(headers.has("Authorization"), false); assert.equal(headers.has("Origin"), false); assert.equal(headers.has("Referer"), false);
      return html(sample(file));
    };
    const gateway = createRestrictedMangaSearchGateway({ outbound, permission: async checked => { assert.equal(checked, id); return "allowed"; } });
    const response = await gateway(browserRequest(nodeSearchPayload(id, req(keyword, language)), { headers: { Cookie: "private=not-forwarded", Authorization: "private" } }));
    assert.equal(response.status, 200); const value = await response.json(); assert.equal(value.contentLanguage, language); assert.ok(value.data.items.length > 0); assert.equal(value.protocol, MANGA_SEARCH_PROTOCOL); assert.equal(response.headers.get("Cache-Control"), "no-store"); assert.ok(!JSON.stringify(value).includes("not-forwarded"));
  }
});

test("validated Tonari HTTP404 no-match is empty while generic 404 and mismatched response are errors", async () => {
  const keyword = "zzLimitlessMangaNoMatch20261122zz";
  const empty = createRestrictedMangaSearchBackend(async () => html(sample("tonarinoyj-empty.html"), 404));
  assert.deepEqual((await empty.search("tonarinoyj", req(keyword, "ja"), signal())).items, []);
  const generic = createRestrictedMangaSearchBackend(async () => html("<html><title>404 Not Found</title><body>404</body></html>", 404));
  await assert.rejects(generic.search("tonarinoyj", req(keyword, "ja"), signal()), error => errorCode(error) === "HTTP_ERROR");
  const wrong = createRestrictedMangaSearchBackend(async () => html(sample("tonarinoyj-positive.html"), 404));
  await assert.rejects(wrong.search("tonarinoyj", req("ワンパンマン", "ja"), signal()), error => errorCode(error) === "HTTP_ERROR");
});

test("Gangan complete index is cached for a bounded duration and pagination reflects filtered results", async () => {
  let now = 0, calls = 0;
  const backend = createRestrictedMangaSearchBackend(async target => { calls++; assert.equal(String(target), "https://www.ganganonline.com/search"); return html(sample("ganganonline-index.html")); }, () => now);
  const first = await backend.search("ganganonline", req("上城", "ja"), signal()); assert.equal(first.items[0].itemId, "2607"); assert.equal(first.pagination.totalItems, 1);
  const broad = await backend.search("ganganonline", req("ん", "ja"), signal()); assert.equal(broad.items.length, 24);
  const next = await backend.search("ganganonline", { ...req("ん", "ja"), pagination: broad.pagination.next! }, signal());
  assert.equal(next.pagination.totalItems, broad.pagination.totalItems); assert.ok(next.items.every(item => !broad.items.some(previous => item.itemId === previous.itemId))); assert.equal(calls, 1);
  now = GANGAN_INDEX_TTL_MS - 1; await backend.search("ganganonline", req("上城", "ja"), signal()); assert.equal(calls, 1);
  now++; await backend.search("ganganonline", req("上城", "ja"), signal()); assert.equal(calls, 2);
});

test("GANMA next page uses discovered official action and passes the opaque source cursor unchanged", async () => {
  const keyword = "おうち彼氏";
  const firstPage = parseGanmaSearch(sample("ganma-positive.html"), req(keyword, "ja"));
  const calls: { url: string; method: string }[] = [];
  const backend = createRestrictedMangaSearchBackend(async (target, init) => {
    const url = new URL(String(target)); calls.push({ url: url.href, method: init?.method ?? "GET" });
    if (url.pathname.includes("/_next/static/")) return new Response(sample("ganma-search-action.js.txt"), { headers: { "Content-Type": "application/javascript" } });
    assert.equal(url.href, buildSearchRequest("ganma", req(keyword, "ja")).url);
    if (init?.method !== "POST") return html(sample("ganma-positive.html"));
    const headers = new Headers(init.headers); const currentAction = sample("ganma-search-action.js.txt").match(/"([a-f\d]{40,64})"/)![1];
    assert.equal(headers.get("Next-Action"), currentAction); assert.equal(headers.get("Origin"), "https://ganma.jp"); assert.equal(headers.get("Content-Type"), "text/plain;charset=UTF-8");
    assert.deepEqual(JSON.parse(String(init.body)), [{ keyword, after: firstPage.pagination.next?.kind === "cursor" ? firstPage.pagination.next.cursor : undefined }]);
    return new Response(sample("ganma-action-next.txt"), { headers: { "Content-Type": "text/x-component" } });
  });
  const initial = await backend.search("ganma", req(keyword, "ja"), signal());
  const next = await backend.search("ganma", { ...req(keyword, "ja"), pagination: initial.pagination.next! }, signal());
  assert.equal(initial.items.length, 20); assert.equal(next.items.length, 5); assert.equal(next.pagination.next, null); assert.equal(next.warnings?.[0].code, "SEARCH_MATCH_UNVERIFIED");
  assert.deepEqual(calls.map(c => c.method), ["GET", "GET", "POST"]);
});

test("search rejects changed or missing GANMA action contracts and never runs website scripts", async () => {
  const initial = parseGanmaSearch(sample("ganma-positive.html"), req("おうち彼氏", "ja")); let posts = 0;
  const backend = createRestrictedMangaSearchBackend(async (url, init) => {
    if (init?.method === "POST") posts++;
    return String(url).includes("/_next/static/") ? new Response('globalThis.scriptShouldNotRun = true;', { headers: { "Content-Type": "application/javascript" } }) : html(sample("ganma-positive.html"));
  });
  await assert.rejects(backend.search("ganma", { ...req("おうち彼氏", "ja"), pagination: initial.pagination.next! }, signal()), error => errorCode(error) === "PARSE_FAILED");
  assert.equal(posts, 0); assert.equal(Object.hasOwn(globalThis, "scriptShouldNotRun"), false);
});

test("MANGA Plus real regional failures are not cached or returned as HTTP200 empty searches", async () => {
  const calls: string[] = [];
  const gateway = createRestrictedMangaSearchGateway({ outbound: async target => {
    const url = new URL(String(target)); calls.push(url.searchParams.get("lang")!);
    const bytes = readFileSync(resolve(fixtures, `mangaplus-${url.searchParams.get("lang")}-geo.bin`));
    return new Response(bytes, { headers: { "Content-Type": "application/x-protobuf" } });
  } });
  for (const language of ["en", "fr", "ru", "en"] as const) {
    const response = await gateway(browserRequest(nodeSearchPayload("mangaplus", req("ONE PIECE", language))));
    assert.equal(response.status, 502); assert.deepEqual(await response.json(), { error: "geoip_blocking", upstreamStatus: 200 });
  }
  assert.deepEqual(calls, ["eng", "fra", "rus", "eng"]);
});

// Controlled successful Protobuf catalog, explicitly separate from live geo fixtures.
function controlledCatalog(language: number) {
  const v = (n: number): Buffer => { const values = []; do { values.push((n % 128) | (n >= 128 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return Buffer.from(values); };
  const field = (n: number, bytes: Buffer): Buffer => Buffer.concat([v(n * 8 + 2), v(bytes.length), bytes]);
  const title = Buffer.concat([v(8), v(100), field(2, Buffer.from("ONE PIECE")), ...(language ? [v(56), v(language)] : [])]);
  return field(1, field(35, field(3, field(2, title))));
}
test("controlled MANGA Plus catalog covers all three official tabs and keeps caches separate by actual language", async () => {
  let now = 0; const calls: string[] = [];
  const backend = createRestrictedMangaSearchBackend(async target => {
    const url = new URL(String(target)); calls.push(`${url.searchParams.get("lang")}:${url.searchParams.get("type")}`);
    const language = url.searchParams.get("lang"); return new Response(new Uint8Array(controlledCatalog(language === "fra" ? 2 : language === "rus" ? 5 : 0)), { headers: { "Content-Type": "application/x-protobuf" } });
  }, () => now);
  for (const language of ["en", "fr", "ru"] as const) {
    const result = await backend.search("mangaplus", req("ONE", language), signal()); assert.equal(result.items.length, 1); assert.equal(result.items[0].contentLanguage, language); assert.equal(result.pagination.totalItems, 1); assert.equal(result.strategy, "catalog_index");
    assert.deepEqual((await backend.search("mangaplus", req("No such title", language), signal())).items, []);
  }
  assert.equal(calls.length, 9); assert.deepEqual(calls.slice(0, 3), ["eng:serializing", "eng:completed", "eng:one-shot"]);
  now = MANGA_PLUS_INDEX_TTL_MS; await backend.search("mangaplus", req("ONE", "en"), signal()); assert.equal(calls.length, 12);
});

test("a failed catalog tab does not become a complete or cached MANGA Plus library", async () => {
  let broken = true, calls = 0;
  const backend = createRestrictedMangaSearchBackend(async target => {
    calls++; if (broken && new URL(String(target)).searchParams.get("type") === "completed") return new Response(new Uint8Array([18, 2, 8, 2]), { headers: { "Content-Type": "application/x-protobuf" } });
    return new Response(new Uint8Array(controlledCatalog(0)), { headers: { "Content-Type": "application/x-protobuf" } });
  });
  await assert.rejects(backend.search("mangaplus", req("ONE", "en"), signal()), error => errorCode(error) === "MAINTENANCE"); assert.equal(calls, 2);
  broken = false; assert.equal((await backend.search("mangaplus", req("ONE", "en"), signal())).items.length, 1); assert.equal(calls, 5);
});

test("endpoint rejects foreign origins, legacy protocols, unsupported languages, unknown sources and arbitrary targets before outbound", async () => {
  let calls = 0;
  const gateway = createRestrictedMangaSearchGateway({ outbound: async () => { calls++; throw Error("must not fetch"); } });
  const payload = nodeSearchPayload("dongman", req("女儿", "zh"));
  const foreignHeaders: Record<string, string>[] = [{ Origin: "https://foreign.invalid" }, { Origin: "null" }, { Origin: origin, "Sec-Fetch-Site": "cross-site" }];
  for (const headers of foreignHeaders) assert.equal((await gateway(browserRequest(payload, { headers }))).status, 403);
  assert.equal((await gateway(new Request(`${origin}/api/manga/search`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }))).status, 403);
  assert.equal((await gateway(browserRequest(payload, { headers: { "Content-Type": "text/plain" } }))).status, 415);
  assert.equal((await gateway(new Request(`${origin}/api/manga/search`))).status, 405);
  for (const input of [{ ...payload, url: "https://private.invalid/" }, { ...payload, providerId: "unknown" }, { ...payload, contentLanguage: "ja" }, { ...payload, protocol: MANGA_NODE_PROTOCOL }, { ...payload, pagination: { kind: "page", page: 1, cursor: "x" } }, { ...payload, pagination: { kind: "cursor", cursor: "https://private.invalid/" } }, { ...payload, keyword: " " }, { ...payload, keyword: "x".repeat(101) }, { ...payload, parameters: { contentLanguage: "zh" } }, nodeSearchPayload("dm5", req("作品", "zh"))]) assert.equal((await gateway(browserRequest(input))).status, 400);
  assert.equal((await gateway(browserRequest({ ...payload, keyword: "x".repeat(5000) }))).status, 400); assert.equal(calls, 0);
});

test("global disable and unavailable configuration deny new-source search without upstream requests", async () => {
  let calls = 0;
  for (const decision of ["source_disabled", "source_config_unavailable"] as const) {
    const gateway = createRestrictedMangaSearchGateway({ permission: async () => decision, outbound: async () => { calls++; throw Error("no network"); } });
    const response = await gateway(browserRequest(nodeSearchPayload("dongman", req("女儿", "zh"))));
    assert.equal(response.status, decision === "source_disabled" ? 403 : 503); assert.equal((await response.json()).error, decision);
  }
  assert.equal(calls, 0);
});

test("redirects to other hosts, changed paths, protocols and queries are refused and redirect hops are bounded", async () => {
  for (const location of ["https://private.invalid/search?keyword=%E5%A5%B3%E5%84%BF", "http://www.dongmanmanhua.cn/search?keyword=%E5%A5%B3%E5%84%BF", "/admin", "/search?keyword=changed"]) {
    let calls = 0;
    const backend = createRestrictedMangaSearchBackend(async () => { calls++; return new Response(null, { status: 302, headers: { Location: location } }); });
    await assert.rejects(backend.search("dongman", req("女儿", "zh"), signal()), error => errorCode(error) === "ACCESS_FAILED"); assert.equal(calls, 1);
  }
  let calls = 0;
  const loop = createRestrictedMangaSearchBackend(async target => { calls++; return new Response(null, { status: 302, headers: { Location: String(target) } }); });
  await assert.rejects(loop.search("dongman", req("女儿", "zh"), signal()), error => errorCode(error) === "ACCESS_FAILED"); assert.equal(calls, 3);
});

test("unexpected MIME, truncated bodies, oversized responses and invalid parsing are errors, never empty data", async () => {
  const responses = [() => new Response("<html>challenge</html>", { headers: { "Content-Type": "application/json" } }), () => new Response(sample("dongman-positive.html"), { headers: { "Content-Type": "text/html", "Content-Length": "1" } }), () => html("<html><body>Unrecognized HTML</body></html>")];
  for (const response of responses) await assert.rejects(createRestrictedMangaSearchBackend(async () => response()).search("dongman", req("女儿", "zh"), signal()), error => errorCode(error) === "PARSE_FAILED");
  let cancelled = false;
  const tooLarge = createRestrictedMangaSearchBackend(async () => new Response(new ReadableStream({ cancel() { cancelled = true; } }), { headers: { "Content-Type": "text/html", "Content-Length": String(MANGA_DOCUMENT_LIMIT + 1) } }));
  await assert.rejects(tooLarge.search("dongman", req("女儿", "zh"), signal()), error => errorCode(error) === "PARSE_FAILED"); assert.equal(cancelled, true);
});

test("timeouts include stalled permission reads and uncancellable outbound; aborted requests return cancellation", async () => {
  const payload = nodeSearchPayload("dongman", req("女儿", "zh"));
  for (const stall of ["permission", "outbound"] as const) {
    let aborted = false;
    const gateway = createRestrictedMangaSearchGateway({ timeoutMs: 25, ...(stall === "permission" ? { permission: async () => new Promise<"allowed">(() => {}) } : {}), outbound: async (_target, init) => { init?.signal?.addEventListener("abort", () => { aborted = true; }); return new Promise(() => {}); } });
    const response = await gateway(browserRequest(payload)); assert.equal(response.status, 504); assert.equal((await response.json()).error, "upstream_timeout"); if (stall === "outbound") assert.equal(aborted, true);
  }
  const controller = new AbortController();
  const gateway = createRestrictedMangaSearchGateway({ outbound: async () => new Promise(() => {}) });
  const pending = gateway(browserRequest(payload, { signal: controller.signal })); await tick(); controller.abort();
  assert.equal((await pending).status, 408);
});

test("server concurrency and rolling request window are bounded and released after failures", async () => {
  let finish!: () => void;
  const gate = new Promise<void>(resolve => { finish = resolve; });
  const gateway = createRestrictedMangaSearchGateway({ permission: async () => { await gate; return "source_disabled"; } });
  const payload = nodeSearchPayload("dongman", req("女儿", "zh"));
  const waiting = Array.from({ length: 4 }, () => gateway(browserRequest(payload))); await tick();
  const busy = await gateway(browserRequest(payload)); assert.equal(busy.status, 429); assert.equal((await busy.json()).error, "gateway_busy");
  finish(); assert.ok((await Promise.all(waiting)).every(response => response.status === 403)); assert.equal((await gateway(browserRequest(payload))).status, 403);
  let now = 0; const limited = createRestrictedMangaSearchGateway({ now: () => now });
  for (let n = 0; n < 120; n++) assert.equal((await limited(browserRequest({ ...payload, providerId: "unknown" }))).status, 400);
  assert.equal((await limited(browserRequest(payload))).status, 429); now = 60_000;
  assert.equal((await limited(browserRequest({ ...payload, providerId: "unknown" }))).status, 400);
});

test("browser transport and client distinguish empty, network, parsing, maintenance, rate and region states", async () => {
  const cases = [{ response: () => html(sample("dongman-empty.html")), keyword: "zzLimitlessMangaNoMatch20261122zz", state: "empty" }, { response: () => { throw new TypeError("private network failure"); }, keyword: "女儿", state: "access_failed" }, { response: () => html("<html><body>Not a search result</body></html>"), keyword: "女儿", state: "parse_failed" }, { response: () => html("maintenance", 503), keyword: "女儿", state: "maintenance" }, { response: () => new Response("rate", { status: 429, headers: { "Retry-After": "2" } }), keyword: "女儿", state: "rate_limited" }];
  for (const entry of cases) {
    const gateway = createRestrictedMangaSearchGateway({ outbound: async () => entry.response() });
    const transport = createRestrictedMangaSearchTransport(async (target, init) => {
      assert.equal(String(target), "/api/manga/search"); assert.equal(init?.mode, "same-origin"); assert.equal(init?.credentials, "same-origin"); assert.equal(init?.redirect, "error"); assert.equal(new Headers(init?.headers).has("Authorization"), false);
      return gateway(browserRequest(JSON.parse(String(init?.body))));
    });
    const client = new MangaSearchClient({ adapters: createSearchOnlyMangaAdapters(transport) });
    const result = await client.searchSource("dongman", req(entry.keyword, "zh")); assert.equal(result.state, entry.state); assert.equal(result.data !== undefined, entry.state === "empty"); assert.ok(!JSON.stringify(result).includes("private")); if (entry.state === "rate_limited") assert.equal(result.error?.retryAfterMs, 2000);
  }
  const transport = createRestrictedMangaSearchTransport(async () => Response.json({ error: "geoip_blocking", upstreamStatus: 200 }, { status: 502 }));
  const result = await new MangaSearchClient({ adapters: createSearchOnlyMangaAdapters(transport) }).searchSource("mangaplus", req("ONE PIECE", "en")); assert.equal(result.state, "region_unavailable"); assert.equal(result.data, undefined); assert.equal(result.error?.httpStatus, 200);
});

test("response protocol checks language, pagination and optional metadata, and strips unknown upstream fields", () => {
  const r = req("女儿", "zh"); const data = parseDongmanSearch(sample("dongman-positive.html"), r);
  const value = { protocol: MANGA_SEARCH_PROTOCOL, providerId: "dongman" as const, contentLanguage: "zh" as const, fetchedAt: new Date().toISOString(), data, secret: "not returned" };
  const valid = validateMangaSearchResponse(value, "dongman", r); assert.ok(!JSON.stringify(valid).includes("not returned"));
  for (const invalid of [{ ...value, contentLanguage: "ja" }, { ...value, protocol: MANGA_NODE_PROTOCOL }, { ...value, data: { ...data, pagination: { ...data.pagination, current: { kind: "page", page: 2 } } } }, { ...value, data: { ...data, pagination: { ...data.pagination, next: { kind: "page", page: 2 }, hasMore: true } } }, { ...value, data: { ...data, items: [{ ...data.items[0], coverUrl: "javascript:alert(1)" }] } }, { ...value, data: { ...data, items: [{ ...data.items[0], authors: [100] }] } }, { ...value, data: { ...data, items: [{ ...data.items[0], summary: {} }] } }, { ...value, data: { ...data, items: [null] } }]) assert.throws(() => validateMangaSearchResponse(invalid, "dongman", r), error => ["PARSE_FAILED", "PROTOCOL_MISMATCH"].includes(errorCode(error) ?? ""));
});

test("v3 Chinese browser requests are validated then translated to existing node v2 and normalized back", async () => {
  const r = req("史莱姆", "zh"), expectedUrl = buildSearchRequest("dm5", r).url;
  const env = { MANGA_NODE_URL: "https://node.example.test", MANGA_NODE_KEY: "K".repeat(43), MANGA_SITE_ORIGIN: origin, NODE_ENV: "production" };
  let calls = 0;
  const gateway = createMangaNodeGateway(() => env, async (_target, init) => {
    calls++; const body = JSON.parse(String(init?.body)); assert.equal(body.protocol, MANGA_NODE_PROTOCOL); assert.equal(body.contentLanguage, undefined); assert.equal(body.providerId, "dm5");
    return Response.json({ protocol: MANGA_NODE_PROTOCOL, providerId: "dm5", sourceUrl: expectedUrl, contentType: "text/html", document: "<html><body>Controlled legacy node response</body></html>", fetchedAt: new Date().toISOString() });
  });
  const transport = createMangaNodeTransport(async (_target, init) => gateway(new Request(`${origin}/api/manga/search-document`, { method: "POST", body: init?.body, headers: { Origin: origin, "Content-Type": "application/json" } })));
  const response = await transport.searchDocument("dm5", r, signal()); assert.equal(response.protocol, MANGA_SEARCH_PROTOCOL); assert.equal(response.contentLanguage, "zh"); assert.equal(calls, 1);
  const invalid = await gateway(browserRequest({ ...nodeSearchPayload("dm5", r), contentLanguage: "ja" })); assert.equal(invalid.status, 400); assert.equal(calls, 1);
  assert.throws(() => validateSearchDocument({ ...response, protocol: MANGA_NODE_PROTOCOL, contentLanguage: "en" }, "dm5", r), error => errorCode(error) === "PARSE_FAILED");
});

test("catalog cache is bounded, copied and expires independently of result cache", () => {
  let now = 0; const cache = new MangaIndexCache(2, () => now);
  const item: MangaItem = { providerId: "mangaplus", contentLanguage: "en", itemId: "100", title: "ONE PIECE", sourceUrl: "https://mangaplus.shueisha.co.jp/titles/100" };
  cache.set("en", [item], 100); cache.set("fr", [{ ...item, contentLanguage: "fr" }], 100);
  const copy = cache.get("en")!; copy[0].title = "local mutation";
  cache.set("ru", [{ ...item, contentLanguage: "ru" }], 100); assert.equal(cache.get("fr"), undefined); assert.equal(cache.get("en")?.[0].title, "ONE PIECE");
  now = 100; assert.equal(cache.get("en"), undefined); assert.equal(cache.get("ru"), undefined);
});

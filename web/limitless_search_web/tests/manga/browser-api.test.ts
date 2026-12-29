import assert from "node:assert/strict";
import test from "node:test";
import { LANGUAGE_CODES } from "../../src/lib/locale";
import { mangaErrorText } from "../../src/lib/manga-i18n";
import { CloudflareChallengeError, fetchSiteApi, siteChallengeText } from "../../src/lib/site-api";
import { readSiteWrite } from "../../src/lib/site-request";
import { loadMangaConfig } from "../../src/lib/manga/browser-api";
import { MangaSearchClient } from "../../src/lib/manga/client";
import { MangaRequestError } from "../../src/lib/manga/errors";
import { MANGA_NODE_PROTOCOL } from "../../src/lib/manga/node-protocol";
import { createMangaNodeTransport } from "../../src/lib/manga/node-transport";
import { createUnifiedMangaSearchAdapters } from "../../src/lib/manga/search-all-transport";
import { createMangaFullSearchGateway } from "../../src/lib/manga/search-all-server";
import { MangaSearchController } from "../../src/lib/manga/search-controller";
import { createRestrictedMangaSearchTransport } from "../../src/lib/manga/search-transport";
import { blockedMangaSourceConfig, defaultMangaSources } from "../../src/lib/manga/source-settings";
import { MangaSourceSettingsStore } from "../../src/lib/manga/source-settings-store";
import type { MangaAdapter, Operation, ProviderId, SearchRequest, SourceSearchResult } from "../../src/lib/manga/types";

const search: SearchRequest = { keyword: "史莱姆", contentLanguage: "zh", pagination: { kind: "page", page: 1 } };
const item = { protocol: MANGA_NODE_PROTOCOL, providerId: "tuku", itemId: "/manga-68201/" } as const;
const chapter = { ...item, chapterId: "/chapter660224/" };
const config = { ...defaultMangaSources(), policyState: "saved", nodeState: "configured", revision: "1" };
const signal = () => new AbortController().signal;
const challenge = (status = 403) => new Response("<html>verification body</html>", {
  status, headers: { "Content-Type": "text/html", "CF-Mitigated": "challenge" },
});

function assertSiteRequest(init: RequestInit | undefined, expected: AbortSignal) {
  assert.equal(init?.mode, "same-origin");
  assert.equal(init?.credentials, "same-origin");
  assert.equal(init?.redirect, "error");
  assert.equal(init?.cache, "no-store");
  assert.equal(init?.referrerPolicy, "strict-origin");
  assert.equal(init?.signal, expected);
  const headers = new Headers(init?.headers);
  assert.equal(headers.has("Cookie"), false);
  assert.equal(headers.has("Authorization"), false);
  return headers;
}

test("site config uses browser-managed credentials and a normal JSON response", async () => {
  const controller = signal();
  const value = await loadMangaConfig(controller, async (path, init) => {
    assert.equal(path, "/api/manga/config");
    assert.equal(init?.method ?? "GET", "GET");
    assert.equal(assertSiteRequest(init, controller).get("Accept"), "application/json");
    return Response.json(config);
  });
  assert.deepEqual(value, config);
});

test("site JSON forms use the pinned public origin, a bounded body and an exact JSON media type", async () => {
  const origin = "https://search.example.test";
  const request = (body: string, headers: Record<string, string> = {}) => new Request("http://web:3200/api/admin/settings", {
    method: "PATCH", headers: { Origin: origin, "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json; charset=utf-8", ...headers }, body,
  });
  const input = JSON.stringify({ values: { enabled: true } });
  assert.deepEqual(await readSiteWrite(request(input), 1024, origin), { ok: true, data: JSON.parse(input) });
  for (const [req, status] of [
    [request(input, { Origin: "https://other.example.test" }), 403],
    [request(input, { "Sec-Fetch-Site": "cross-site" }), 403],
    [request(input, { "Content-Type": "text/plain" }), 415],
    [request("null"), 400], [request(input), 400],
  ] as const) {
    const result = await readSiteWrite(req, 8, origin);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.response.status, status);
      assert.match(result.response.headers.get("Cache-Control")!, /no-store/);
    }
  }
});

test("routine configuration polling preserves route identity until the effective settings change", async () => {
  const next = structuredClone(config);
  const store = new MangaSourceSettingsStore(async () => structuredClone(next), () => ({ getItem: () => null, setItem: () => {} }));
  await store.refresh();
  const before = store.snapshot().sources;
  const refresh = store.refresh();
  assert.equal(store.snapshot().sources, before);
  await refresh;
  assert.equal(store.snapshot().sources, before);
  next.sources[0].enabled = false;
  await store.refresh();
  assert.notEqual(store.snapshot().sources, before);
  assert.equal(store.snapshot().sources[0].enabled, false);
});

test("a challenged policy refresh cancels work and stays closed until valid settings return", async () => {
  let reply = Response.json(config);
  const store = new MangaSourceSettingsStore(s => loadMangaConfig(s, async () => reply),
    () => ({ getItem: () => null, setItem: () => {} }));
  await store.refresh();
  let active!: AbortSignal;
  const work = assert.rejects(store.run("tuku", "detail", signal(), inner => {
    active = inner;
    return new Promise(() => {});
  }), error => error instanceof MangaRequestError && error.diagnostic.code === "CLOUDFLARE_CHALLENGE");
  await Promise.resolve();
  reply = challenge();
  await store.refresh();
  await work;
  assert.equal(active.aborted, true);
  assert.equal(store.snapshot().challengeStatus, 403);
  assert.equal(store.snapshot().global.policyState, "unavailable");
  assert.ok(store.snapshot().sources.every(s => !s.enabled));
  assert.equal(store.denied("dm5", "zip")?.diagnostic.code, "CLOUDFLARE_CHALLENGE");
  assert.equal(JSON.stringify(store.snapshot()).includes("verification body"), false);
  for (const state of ["invalid", "unavailable"] as const) {
    reply = Response.json(blockedMangaSourceConfig(state, "configured"), { status: 503 });
    await store.refresh();
    assert.equal(store.snapshot().challengeStatus, undefined);
    assert.equal(store.snapshot().global.policyState, state);
    assert.equal(store.denied("tuku", "detail")?.diagnostic.code, "SOURCE_CONFIG_UNAVAILABLE");
  }
  for (reply of [Response.json(config, { status: 503 }), new Response(JSON.stringify(config), { headers: { "Content-Type": "text/html" } })]) {
    await store.refresh();
    assert.ok(store.snapshot().sources.every(s => !s.enabled));
  }
  reply = Response.json(config);
  await store.refresh();
  assert.equal(store.denied("tuku", "search"), undefined);
  assert.equal(store.stats().active, 0);
});

test("all five POST endpoints handle a challenge before parsing JSON or images", async () => {
  const expected = signal();
  for (const status of [200, 403, 503]) {
    const paths = new Set<string>();
    const fetcher: typeof fetch = async (path, init) => {
      const headers = assertSiteRequest(init, expected);
      assert.equal(init?.method, "POST");
      assert.equal(headers.get("Accept"), path === "/api/manga/image-bytes" ? "image/*" : "application/json");
      assert.equal(headers.get("Content-Type"), "application/json");
      paths.add(String(path));
      return challenge(status);
    };
    const node = createMangaNodeTransport(fetcher);
    const cases: [Operation, () => Promise<unknown>][] = [
      ["search", () => createUnifiedMangaSearchAdapters(fetcher)[0].search(search, { signal: expected })],
      ["search", () => createRestrictedMangaSearchTransport(fetcher).search("dongman", search, expected)],
      ["search", () => node.searchDocument("tuku", search, expected)],
      ["detail", () => node.sourceDocument({ ...item, operation: "detail" }, expected)],
      ["catalog", () => node.sourceDocument({ ...item, operation: "catalog" }, expected)],
      ["chapterImages", () => node.sourceDocument({ ...chapter, operation: "chapterImages" }, expected)],
      ["imageBytes", () => node.imageBytes({ ...chapter, pageIndex: 0, expectedPages: 18 }, expected)],
    ];
    for (const [operation, call] of cases) {
      await assert.rejects(call, error => {
        assert.ok(error instanceof MangaRequestError);
        const safe = error.diagnostic;
        assert.equal(safe.operation, operation);
        assert.equal(safe.code, "CLOUDFLARE_CHALLENGE");
        assert.equal(safe.httpStatus, status);
        assert.equal(safe.retryable, false);
        assert.ok(!JSON.stringify(safe).includes("verification body"));
        for (const language of LANGUAGE_CODES) assert.equal(mangaErrorText(safe, language), siteChallengeText[language]);
        return true;
      });
    }
    assert.deepEqual([...paths].sort(), ["/api/manga/image-bytes", "/api/manga/search", "/api/manga/search-all", "/api/manga/search-document", "/api/manga/source-document"]);
  }
});

test("a challenge is discarded without reading it, and a plain 403 is never called a challenge", async () => {
  let discarded = false;
  const response = new Response(new ReadableStream({ cancel() { discarded = true; } }), {
    status: 403, headers: { "cf-mitigated": "challenge", "Content-Type": "text/html" },
  });
  await assert.rejects(fetchSiteApi("/api/search/captcha", { method: "POST" }, async () => response), CloudflareChallengeError);
  assert.equal(discarded, true);
  for (const [status, body, code] of [
    [403, "origin_rejected", "SITE_ORIGIN_REJECTED"], [403, "captcha_failed", "SEARCH_CAPTCHA_FAILED"],
    [503, "captcha_unavailable", "SEARCH_CAPTCHA_UNAVAILABLE"], [403, "source_disabled", "SOURCE_DISABLED"],
    [403, "unclassified", "HTTP_ERROR"], [429, "busy", "RATE_LIMITED"], [504, "timeout", "TIMEOUT"],
  ] as const) {
    const adapter = createUnifiedMangaSearchAdapters(async () => Response.json({ error: body, message: "test-only private text" }, { status }))[0];
    await assert.rejects(adapter.search(search, { signal: signal() }), error => {
      assert.ok(error instanceof MangaRequestError);
      assert.equal(error.diagnostic.code, code);
      assert.equal(error.diagnostic.httpStatus, status);
      assert.ok(!error.message.includes("private text"));
      return true;
    });
  }
  const plain = createUnifiedMangaSearchAdapters(async () => new Response("<html>Forbidden</html>", {
    status: 403, headers: { "Content-Type": "text/html", "cf-ray": "example" },
  }))[0];
  await assert.rejects(plain.search(search, { signal: signal() }), error => error instanceof MangaRequestError && error.diagnostic.code === "HTTP_ERROR");
});

test("pinned HTTPS origin, existing search ticket and trace survive a proxied whole search", async () => {
  const origin = "https://search.example.test:8443";
  const ticket = "a".repeat(64), searchId = "8e078f1c-d061-4c7e-b4b2-ea0fabbec343", expected = signal();
  let logged = "", verified = 0;
  const gateway = createMangaFullSearchGateway({
    siteOrigin: () => origin,
    authorize: async (request, keyword, provider) => {
      assert.equal(request.headers.get("X-Search-Ticket"), ticket);
      assert.equal(keyword, search.keyword); assert.equal(provider, "tuku"); verified++;
      return null;
    },
    search: async (providerId, request) => {
      assert.equal(request.searchTicket, undefined);
      return { providerId, items: [], match: "source_search", pagination: { current: request.pagination, next: null, hasMore: false } };
    },
    record: async id => { logged = id; },
  });
  const adapter = createUnifiedMangaSearchAdapters(async (path, init) => {
    const headers = assertSiteRequest(init, expected);
    headers.set("Origin", origin); headers.set("Host", "web:3200"); headers.set("Sec-Fetch-Site", "same-origin");
    assert.ok(!String(init?.body).includes(ticket));
    return gateway(new Request("http://web:3200" + path, { ...init, headers }));
  })[0];
  const result = await adapter.search({ ...search, searchId, searchTicket: ticket }, { signal: expected });
  assert.equal(verified, 1); assert.equal(logged, searchId); assert.deepEqual(result.items, []);
});

test("a challenged search cancels pending routes and keeps already completed titles", async () => {
  const ids = ["tuku", "dm5", "manben", "manhuagui", "dumanwu"] as const;
  const calls: string[] = [];
  const adapters: MangaAdapter[] = ids.map(providerId => ({ providerId, search: async (req, { signal }) => {
    calls.push(providerId);
    if (providerId === "dm5") throw new MangaRequestError(providerId, "search", "CLOUDFLARE_CHALLENGE");
    if (providerId !== "tuku") return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
    return { providerId, match: "source_search", items: [{ title: "漫画", providerId, itemId: "1", sourceUrl: "https://www.tuku.cc/manga-1/" }], pagination: { current: req.pagination, next: null, hasMore: false } };
  } }));
  let visible: Partial<Record<ProviderId, SourceSearchResult>> = {};
  const controller = new MangaSearchController(new MangaSearchClient({ adapters, concurrency: 1, timeoutMs: 500 }), result => { visible = result; }, true);
  await controller.start({ keyword: search.keyword, providers: [...ids], pages: {}, contentLanguage: "zh" });
  assert.equal(visible.tuku?.data?.items.length, 1); assert.equal(visible.dm5?.error?.code, "CLOUDFLARE_CHALLENGE");
  assert.ok(ids.slice(2).every(id => visible[id]?.state === "cancelled"));
  assert.deepEqual(calls, ["tuku", "dm5"]);
});

test("a challenged submission cannot cancel or reuse a different search for the same title", async () => {
  const requests: string[] = [];
  const client = new MangaSearchClient({ concurrency: 1, adapters: [{ providerId: "tuku", search: async request => {
    requests.push(request.searchId!);
    if (request.searchId === "first") throw new MangaRequestError("tuku", "search", "CLOUDFLARE_CHALLENGE");
    return { providerId: "tuku", match: "source_search", items: [], pagination: { current: request.pagination, next: null, hasMore: false } };
  } }] });
  const [first, second] = await Promise.all(["first", "second"].map(searchId => client.searchSource("tuku", { ...search, searchId })));
  assert.deepEqual(requests, ["first", "second"]);
  assert.equal(first.error?.code, "CLOUDFLARE_CHALLENGE");
  assert.equal(second.state, "empty");
});

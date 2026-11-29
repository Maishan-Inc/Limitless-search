import test from "node:test";
import assert from "node:assert/strict";
import { buildSearchRequest, createBrowserTransport, createBrowserSearchAdapter, MangaSearchClient, MangaDiagnostics, itemKey, chapterKey, imageFormat, readImageBytes, chapterPageIssues, type CapabilityEvidence, type MangaImage, type ChapterImages } from "../../src/lib/manga";
import { PROVIDER_IDS } from "../../src/lib/manga/types";

const request = { keyword: "史莱姆", pagination: { kind: "page" as const, page: 1 } };
test("source-local identity and chapter identity cannot collide across sources/items", () => {
  assert.notEqual(itemKey({ providerId: "tuku", itemId: "1" }), itemKey({ providerId: "dm5", itemId: "1" }));
  assert.notEqual(chapterKey({ providerId: "tuku", itemId: "a:b", chapterId: "c" }), chapterKey({ providerId: "tuku", itemId: "a", chapterId: "b:c" }));
});

test("observed contracts use correct methods/encoding and refuse unverified pagination/parameters", () => {
  const post = buildSearchRequest("dumanwu", request); assert.equal(post.method, "POST"); assert.equal(post.body?.get("k"), "史莱姆");
  assert.equal(new URL(buildSearchRequest("dm5", request).url).searchParams.get("language"), "1");
  assert.equal(new URL(buildSearchRequest("rumanhua", request).url).searchParams.get("key"), "史莱姆");
  assert.match(buildSearchRequest("manhuagui", { ...request, pagination: { kind: "page", page: 2 } }).url, /_p2\.html$/);
  assert.throws(() => buildSearchRequest("dumanwu", { ...request, pagination: { kind: "page", page: 2 } }));
  assert.throws(() => buildSearchRequest("tuku", { ...request, parameters: { unknown: true } }));
});

test("transport uses browser CORS without credentials and rejects opaque/HTTP/redirect errors", async () => {
  let init: RequestInit | undefined;
  const controller = new AbortController();
  const transport = createBrowserTransport(async (_, options) => { init = options; return new Response("html"); });
  await transport.text("tuku", "search", buildSearchRequest("tuku", request), controller.signal);
  assert.equal(init?.mode, "cors"); assert.equal(init?.credentials, "omit"); assert.equal(init?.signal, controller.signal);
  assert.equal(init?.redirect, "error");
  const cases = [
    { response: new Response("busy", { status: 429, headers: { "retry-after": "2" } }), code: "RATE_LIMITED" },
    { response: new Response(new Uint8Array([255,216,255,224]), { status: 404, headers: { "content-type": "image/jpeg" } }), code: "HTTP_ERROR" },
    { response: { type: "opaque", status: 0 } as Response, code: "ACCESS_FAILED" },
    { response: { type: "cors", status: 200, ok: true, url: "https://mirror.invalid/" } as Response, code: "ACCESS_FAILED" },
  ];
  for (const c of cases) {
    const t = createBrowserTransport(async () => c.response);
    await assert.rejects(t.text("tuku", "search", buildSearchRequest("tuku", request), controller.signal), e => (e as { diagnostic: { code: string } }).diagnostic.code === c.code);
  }
});

test("browser adapter propagates fetch failure without calling parser or providing fixture results", async () => {
  let parsed = false;
  const adapter = createBrowserSearchAdapter("tuku", () => { parsed = true; throw new Error("no fixture"); }, createBrowserTransport(async () => { throw new TypeError("Failed to fetch token=secret"); }));
  const r = await new MangaSearchClient({ adapters: [adapter] }).searchSource("tuku", request);
  assert.equal(parsed, false); assert.equal(r.state, "access_failed"); assert.equal(r.data, undefined); assert.ok(!JSON.stringify(r).includes("secret"));
});

test("browser adapter distinguishes parsing failure from no results", async () => {
  const adapter = createBrowserSearchAdapter("tuku", () => { throw new SyntaxError("secret html"); }, createBrowserTransport(async () => new Response("<html>challenge</html>")));
  const r = await new MangaSearchClient({ adapters: [adapter] }).searchSource("tuku", request);
  assert.equal(r.state, "parse_failed"); assert.equal(r.data, undefined);
});

test("capabilities require fresh browser evidence at the exact page origin; ZIP needs complete chapter/bytes", () => {
  let now = 1000; const d = new MangaDiagnostics("https://test.example", () => now, 1000);
  const proof: CapabilityEvidence = { status: "available", context: "cross_origin_browser", origin: "https://test.example", observedAt: new Date(1000).toISOString(), validUntil: new Date(2000).toISOString(), note: "controlled evidence gate test" };
  assert.equal(d.capability("tuku", "search"), "unverified");
  d.recordEvidence("tuku", "search", { ...proof, context: "terminal" }); assert.equal(d.capability("tuku", "search"), "unverified");
  d.recordEvidence("tuku", "search", { ...proof, origin: "https://other.example" }); assert.equal(d.capability("tuku", "search"), "unverified");
  d.recordEvidence("tuku", "search", proof); assert.equal(d.capability("tuku", "search"), "available");
  d.recordEvidence("tuku", "zip", proof); d.recordEvidence("tuku", "imageDisplay", proof); assert.equal(d.capability("tuku", "zip"), "unverified");
  d.recordEvidence("tuku", "zip", { ...proof, completeChapter: true }); d.recordEvidence("tuku", "chapterImages", proof); assert.equal(d.capability("tuku", "zip"), "unverified");
  d.recordEvidence("tuku", "imageBytes", proof); assert.equal(d.capability("tuku", "zip"), "available");
  d.begin("tuku", "search"); d.record("tuku", "search", "success"); assert.equal(d.get("tuku", "search").state, "success");
  now = 2000; assert.equal(d.capability("tuku", "search"), "unverified"); assert.equal(d.get("tuku", "search").state, "unverified");
  assert.deepEqual(d.snapshot().map(row => row.providerId), [...PROVIDER_IDS]);
});

const image: MangaImage = { providerId: "tuku", itemId: "1", chapterId: "2", imageId: "p0", pageIndex: 0, url: "https://cdn.example/1.png", address: { kind: "unknown" } };
test("image checks reject HTML disguised as an image and expired addresses before any request", async () => {
  const signal = new AbortController().signal;
  const html = createBrowserTransport(async () => new Response("<html>Forbidden</html>", { headers: { "content-type": "image/jpeg" } }));
  await assert.rejects(readImageBytes(image, html, signal), e => (e as { diagnostic: { code: string } }).diagnostic.code === "INVALID_IMAGE");
  let called = false;
  const expired = createBrowserTransport(async () => { called = true; return new Response(); });
  await assert.rejects(readImageBytes({ ...image, address: { kind: "temporary", expiresAt: "2020-01-01T00:00:00Z" } }, expired, signal)); assert.equal(called, false);
  assert.equal(imageFormat(new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])), "png");
});

test("chapter completeness requires expected count, contiguous unique pages and matching identities", () => {
  const c: ChapterImages = { providerId: "tuku", itemId: "1", chapterId: "2", images: [image], expectedPages: 2, missingPageIndices: [], completeness: "complete", resolvedAt: "2026-11-15T00:00:00Z" };
  assert.deepEqual(chapterPageIssues(c).missing, [1]); assert.equal(chapterPageIssues(c).complete, false);
  assert.deepEqual(chapterPageIssues({ ...c, images: [image, image] }).duplicates, [0]);
  assert.equal(chapterPageIssues({ ...c, expectedPages: 1 }).complete, true);
  assert.equal(chapterPageIssues({ ...c, expectedPages: undefined }).complete, false);
});

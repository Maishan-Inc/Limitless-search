import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { getChapter, parseSearchResponse, searchBooks, SourceError } from "../../src/lib/novels/source";
import { fullTextConfigured, getFullChapters, parseFullChapters } from "../../src/lib/novels/fulltext";
import { readSource } from "../../src/lib/novels/http";

const book = "7205966785126861880", id = "7712945776380363326";
const signal = () => new AbortController().signal;
const summary = { book_id: book, title: "测试小说", author: "作者", abstract: "简介", genre: "0", thumb_url: "https://example.test/cover.jpg" };
const item = { title: "推广标题", content: "第一段。\n第二段。", novel_data: { book_id: book, item_id: id, title: "第1章 测试" } };
function full(row: unknown = item) { return { code: 0, data: { item_infos: { [id]: row } } }; }
function env(t: TestContext, values: Record<string, string | undefined>) {
  const original = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
}
const errorStatus = (status: number) => (e: unknown) => e instanceof SourceError && e.status === status;

function officialPage() {
  return `<script>window.__INITIAL_STATE__ = ${JSON.stringify({ page: { bookId: book, bookName: "测试小说", authorName: "作者", chapterListWithVolume: [] } })};\n</script>`;
}

test("search preserves 19-digit string IDs and excludes audio, video and duplicate editions", () => {
  const result = parseSearchResponse({ code: 0, data: { ret_data: [summary, { ...summary }, { ...summary, book_id: "7270410804250577975", genre: "4" }, { ...summary, book_id: "7551347061791149118", genre: "3" }, { ...summary, book_id: Number(book) }] } });
  assert.deepEqual(result, [{ id: book, title: "测试小说", author: "作者", description: "简介", cover: summary.thumb_url }]);
});

test("search covers use the working novel CDN and preserve unrelated or signed URLs", () => {
  for (const path of ["novel-pic/cover~tplv-shrink:640:0.image", "novel-images/cover~tplv-shrink:640:0.image"]) {
    const result = parseSearchResponse({ code: 0, data: { ret_data: [{ ...summary, thumb_url: `https://p6-tt.bytecdn.cn/${path}` }] } });
    assert.equal(result[0].cover, `https://p6-novel.byteimg.com/${path}`);
    assert.equal(result[0].id, book);
  }
  for (const cover of ["https://p6-novel-sign.byteimg.com/cover.image?x-signature=test", summary.thumb_url, "https://p6-tt.bytecdn.cn.example.test/cover.jpg"]) {
    assert.equal(parseSearchResponse({ code: 0, data: { ret_data: [{ ...summary, thumb_url: cover }] } })[0].cover, cover);
  }
  assert.equal(parseSearchResponse({ code: 0, data: { ret_data: [{ ...summary, thumb_url: "http://p6-tt.bytecdn.cn/cover.jpg" }] } })[0].cover, "");
});

test("search treats malformed and error responses differently from valid empty results", () => {
  assert.deepEqual(parseSearchResponse({ code: 0, data: { ret_data: [] } }), []);
  for (const value of [{}, { code: 1, data: { ret_data: [] } }, { code: 0, data: {} }]) assert.throws(() => parseSearchResponse(value), errorStatus(502));
  const rows = [summary, { ...summary, book_id: id, thumb_url: "javascript:alert(1)" }];
  assert.equal(parseSearchResponse({ code: 0, data: { ret_data: rows } })[1].cover, "");
});

test("online search uses the Fanqie search endpoint without fetching every result's catalog", async t => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    calls++;
    const target = new URL(url);
    assert.equal(target.origin, "https://novel.snssdk.com");
    assert.equal(target.searchParams.get("q"), "测试 & 小说");
    assert.equal(options.redirect, "error");
    return Response.json({ code: 0, data: { ret_data: [summary] } });
  });
  assert.equal((await searchBooks(" 测试 & 小说 ", signal()))[0].id, book);
  assert.equal(calls, 1);
});

test("Bing is a fallback when the primary search fails", async t => {
  const hosts: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const host = new URL(url).hostname;
    hosts.push(host);
    if (host === "novel.snssdk.com") return Response.json({ code: 1001 });
    if (host === "cn.bing.com") return new Response(`<rss><channel><item><link>https://fanqienovel.com/page/${book}</link></item></channel></rss>`);
    return new Response(officialPage());
  });
  assert.equal((await searchBooks("测试", signal()))[0].id, book);
  assert.deepEqual(hosts, ["novel.snssdk.com", "cn.bing.com", "fanqienovel.com"]);
});

test("a valid empty primary response does not trigger another search", async t => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => { calls++; return Response.json({ code: 0, data: { ret_data: [] } }); });
  assert.deepEqual(await searchBooks("不存在", signal()), []);
  assert.equal(calls, 1);
});

test("direct book IDs and official links bypass both search engines", async t => {
  t.mock.method(globalThis, "fetch", async (url: string) => { assert.equal(url, `https://fanqienovel.com/page/${book}`); return new Response(officialPage()); });
  for (const q of [book, `https://fanqienovel.com/page/${book}?source=test`]) assert.equal((await searchBooks(q, signal()))[0].id, book);
});

test("aborting search does not start its fallback", async t => {
  const controller = new AbortController();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => { calls++; controller.abort(); throw controller.signal.reason; });
  await assert.rejects(searchBooks("测试", controller.signal), { name: "AbortError" });
  assert.equal(calls, 1);
});

test("invalid search terms are rejected before network requests", async t => {
  t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected network request"); });
  for (const q of [" ", "测".repeat(201)]) await assert.rejects(searchBooks(q, signal()), errorStatus(400));
});

test("full text uses canonical chapter metadata, retaining exact book and chapter identities", () => {
  assert.deepEqual(parseFullChapters(full(), book, [id]).get(id), { id, title: "第1章 测试", paragraphs: ["第一段。", "第二段。"], font: null, excerpt: false });
});

test("full-text parsing rejects wrong-book, wrong-chapter and lossy numeric IDs", () => {
  for (const novel_data of [{ book_id: id }, { item_id: book }, { book_id: Number(book) }]) {
    assert.throws(() => parseFullChapters(full({ ...item, novel_data }), book, [id]), errorStatus(502));
  }
  assert.throws(() => parseFullChapters({ code: 0, data: { book_id: id, item_infos: { [id]: item } } }, book, [id]), errorStatus(502));
});

test("chapter errors, missing content, private-font codepoints and undecoded ciphertext are not exported", () => {
  for (const row of [{ ...item, code: 1 }, { ...item, content: "" }, { ...item, content: "\uE111" }, { ...item, content: "a".repeat(120) }, { ...item, needPay: 1 }, {}]) {
    assert.equal(parseFullChapters(full(row), book, [id]).size, 0);
  }
  assert.equal(parseFullChapters({ code: 0, data: {} }, book, [id]).size, 0);
  assert.throws(() => parseFullChapters({ code: 500 }, book, [id]), errorStatus(502));
});

test("an explicitly returned excerpt remains an excerpt", () => {
  for (const flags of [{ excerpt: true }, { isChapterLock: true }, { is_full_content: false }]) {
    assert.equal(parseFullChapters(full({ ...item, ...flags }), book, [id]).get(id)?.excerpt, true);
  }
});

test("HTML content retains paragraph breaks and omits executable markup and duplicate headings", () => {
  const content = "<h1>第1章 测试</h1><p>第一段 <em>文字</em>。</p><script>hidden()</script><div>第二段。<br>第三段。</div>";
  assert.deepEqual(parseFullChapters(full({ ...item, content }), book, [id]).get(id)?.paragraphs, ["第一段 文字。", "第二段。", "第三段。"]);
});

test("configured API requests use bounded batches and server-only bearer authentication", async t => {
  env(t, { NOVEL_FULLTEXT_API_URL: "http://127.0.0.1:18921/", NOVEL_FULLTEXT_API_TOKEN: "test-secret" });
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    const target = new URL(url);
    assert.equal(target.pathname, "/api/v1/chapters/full");
    assert.equal(target.searchParams.get("book_id"), book);
    assert.equal(target.searchParams.get("item_ids"), id);
    assert.equal((options.headers as Record<string, string>).Authorization, "Bearer test-secret");
    assert.equal(target.searchParams.has("token"), false);
    return Response.json(full());
  });
  assert.equal((await getFullChapters(book, [id], signal())).get(id)?.title, "第1章 测试");
  for (const ids of [[], [id, id], Array.from({ length: 21 }, (_, n) => `7712945776380363${n.toString().padStart(3, "0")}`), ["invalid"]]) {
    await assert.rejects(getFullChapters(book, ids, signal()), errorStatus(400));
  }
});

test("full-text service rejects unsafe configuration and fails explicitly when absent", async t => {
  env(t, { NOVEL_FULLTEXT_API_URL: undefined, NOVEL_FULLTEXT_API_TOKEN: undefined });
  assert.equal(fullTextConfigured(), false);
  await assert.rejects(getFullChapters(book, [id], signal()), errorStatus(503));
  for (const value of ["http://example.test", "file:///tmp/data", "https://user:pass@example.test", "https://example.test?token=x", "https://example.test/#fragment", "not a URL"]) {
    process.env.NOVEL_FULLTEXT_API_URL = value;
    assert.throws(() => fullTextConfigured(), errorStatus(503));
  }
});

test("chapter API shares the full-text adapter used by book downloads", async t => {
  env(t, { NOVEL_FULLTEXT_API_URL: "http://localhost:18921" });
  t.mock.method(globalThis, "fetch", async (url: string) => { assert.equal(new URL(url).hostname, "localhost"); return Response.json(full()); });
  assert.equal((await getChapter(book, id, signal())).excerpt, false);
});

test("a missing API chapter falls back to an explicitly marked official excerpt", async t => {
  env(t, { NOVEL_FULLTEXT_API_URL: "http://localhost:18921" });
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (new URL(url).hostname === "localhost") return Response.json({ code: 0, data: { item_infos: {} } });
    return new Response(`<script>window.__INITIAL_STATE__ = ${JSON.stringify({ reader: { chapterData: { bookId: book, itemId: id, title: "第1章 测试", needPay: 0, isChapterLock: true } } })};\n</script><div class="muye-reader-content"><p>试读内容。</p></div><div class="muye-to-fanqie"></div>`);
  });
  assert.equal((await getChapter(book, id, signal())).excerpt, true);
});

test("request-scoped connections override environment credentials without mutating them", async t => {
  env(t, { NOVEL_FULLTEXT_API_URL: "https://environment.example.test", NOVEL_FULLTEXT_API_TOKEN: "environment-secret" });
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    const host = new URL(url).hostname;
    calls.push(host);
    const expected = host === "one.example.test" ? "one-token" : "two-token";
    assert.equal((options.headers as Record<string, string>).Authorization, `Bearer ${expected}`);
    return Response.json(full());
  });
  const results = await Promise.all([
    getChapter(book, id, signal(), { url: "https://one.example.test", token: "one-token" }),
    getChapter(book, id, signal(), { url: "https://two.example.test", token: "two-token" }),
  ]);
  assert.ok(results.every(chapter => !chapter.excerpt));
  assert.deepEqual(calls.sort(), ["one.example.test", "two.example.test"]);
  assert.equal(process.env.NOVEL_FULLTEXT_API_TOKEN, "environment-secret");
});

test("explicitly disabled full text cannot be re-enabled by environment settings", async t => {
  env(t, { NOVEL_FULLTEXT_API_URL: "https://environment.example.test", NOVEL_FULLTEXT_API_TOKEN: "environment-secret" });
  assert.equal(fullTextConfigured(null), false);
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    assert.equal(new URL(url).hostname, "fanqienovel.com");
    assert.equal((options.headers as Record<string, string>)?.Authorization, undefined);
    return new Response(`<script>window.__INITIAL_STATE__ = ${JSON.stringify({ reader: { chapterData: { bookId: book, itemId: id, title: "试读", needPay: 0, isChapterLock: true } } })};\n</script><div class="muye-reader-content"><p>试读内容。</p></div><div class="muye-to-fanqie"></div>`);
  });
  assert.equal((await getChapter(book, id, signal(), null)).excerpt, true);
});

test("connection tokens reject header injection before any request", async t => {
  t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected network request"); });
  await assert.rejects(getFullChapters(book, [id], signal(), { url: "https://example.test", token: "secret\r\nInjected: value" }), errorStatus(503));
});

test("response byte limits and upstream permission errors remain enforced", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response("over limit"));
  await assert.rejects(readSource("https://example.test", 3, signal()), errorStatus(502));
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 403 }));
  await assert.rejects(readSource("https://example.test", 100, signal()), errorStatus(403));
});

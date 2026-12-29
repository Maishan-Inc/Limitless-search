import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import test from "node:test";
import { Pool } from "pg";
import { strFromU8, unzipSync } from "fflate";
import { closeDatabase, ensureSchema, firstRow } from "../../src/lib/admin-db";
import { getAllSettings, seedDefaultSettings, updateSettingValues } from "../../src/lib/app-settings";
import { listNovelRequestLogs } from "../../src/lib/novel-request-logs";
import { GET } from "../../src/app/api/novels/[operation]/route";
import { createEpub } from "../../src/lib/novels/epub";
import { CloudflareChallengeError } from "../../src/lib/site-api";
import { NOVEL_SETTING_KEYS as keys } from "../../src/lib/novels/settings";
import { getNovelServerConfig } from "../../src/lib/novels/settings-server";
import type { Novel, NovelChapter } from "../../src/lib/novels/types";

const controlURL = process.env.NOVEL_TEST_DATABASE_URL;
const book = "7205966785126861880", chapter = "7712945776380363326";
const title = "第1章 接入测试";

test("EPUB stops on a site challenge instead of silently skipping a chapter or packing HTML as a font", async t => {
  const entries = [chapter, "2"].map(id => ({ id, title, volume: "", available: true, excerptOnly: false }));
  const novel = { id: book, title, author: "", cover: "", description: "", chapters: entries };
  let status = 403;
  const fetch = t.mock.method(globalThis, "fetch", async (input: string, init: RequestInit) => {
    assert.equal(init.credentials, "same-origin");
    if (input.startsWith("/api/novels/chapter") && status === 200) {
      return Response.json({ id: chapter, title, font: "fixture", paragraphs: [title], excerpt: false });
    }
    return new Response("<html>verification</html>", { status, headers: { "cf-mitigated": "challenge" } });
  });
  const download = () => createEpub(novel, entries, new AbortController().signal, () => assert.fail("Unexpected progress"));
  await assert.rejects(download, CloudflareChallengeError);
  assert.equal(fetch.mock.callCount(), 1);
  status = 200;
  await assert.rejects(download, CloudflareChallengeError);
  assert.equal(fetch.mock.callCount(), 3);
});

const state = (value: unknown) => `<script>window.__INITIAL_STATE__ = ${JSON.stringify(value)};\n</script>`;

test("novel channel settings, permissions, reading and EPUB use the same persisted service", { skip: !controlURL, timeout: 60000 }, async t => {
  const url = new URL(controlURL!);
  assert.equal(url.pathname, "/logs_v2_test_control", "A disposable control database is required");
  const control = new Pool({ connectionString: url.href });
  const name = `limitless_novel_test_${randomBytes(10).toString("hex")}`;
  await control.query(`CREATE DATABASE ${name}`);
  url.pathname = `/${name}`;
  const previous = { database: process.env.DATABASE_URL, url: process.env.NOVEL_FULLTEXT_API_URL, token: process.env.NOVEL_FULLTEXT_API_TOKEN };
  process.env.DATABASE_URL = url.href;
  delete process.env.NOVEL_FULLTEXT_API_URL;
  delete process.env.NOVEL_FULLTEXT_API_TOKEN;
  const database = new Pool({ connectionString: url.href });
  let fullTextRequests = 0, officialRequests = 0;
  const server = createServer((request, response) => {
    fullTextRequests++;
    const target = new URL(request.url!, "http://localhost");
    assert.equal(target.pathname, "/api/v1/chapters/full");
    assert.equal(target.searchParams.get("book_id"), book);
    assert.equal(target.searchParams.get("item_ids"), chapter);
    assert.equal(request.headers.authorization, "Bearer true");
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ code: 0, data: { book_id: book, item_infos: { [chapter]: { title, content: "完整正文第一段。\n完整正文第二段。", novel_data: { book_id: book, item_id: chapter, title } } } } }));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const networkFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const target = new URL(typeof input === "string" ? input : input instanceof URL ? input : input.url);
    if (target.hostname === "novel.snssdk.com") {
      return Response.json({ code: 0, data: { ret_data: [{ book_id: book, title: "渠道接入测试", author: "测试作者", genre: "0" }] } });
    }
    if (target.hostname === "fanqienovel.com") {
      officialRequests++;
      if (target.pathname.startsWith("/page/")) return new Response(state({ page: { bookId: book, bookName: "渠道接入测试", authorName: "测试作者", chapterListWithVolume: [[{ itemId: chapter, title, needPay: 0, isChapterLock: true }]] } }));
      return new Response(state({ reader: { chapterData: { bookId: book, itemId: chapter, title, needPay: 0, isChapterLock: true } } }) + '<div class="muye-reader-content"><p>官网试读片段。</p></div><div class="muye-to-fanqie"></div>');
    }
    assert.equal(target.origin, base, "No unexpected external requests in this integration fixture");
    return networkFetch(input, init);
  });
  const route = (operation: string, query: Record<string, string> = {}) => GET(new Request(`http://site.test/api/novels/${operation}?${new URLSearchParams(query)}`), { params: Promise.resolve({ operation }) });
  try {
    await ensureSchema();
    await seedDefaultSettings();
    const admin = await database.query("INSERT INTO admin_users(email,password_hash,created_at,updated_at) VALUES ('novel-test@example.test','fixture',NOW(),NOW()) RETURNING id");
    const adminId = Number(admin.rows[0].id);
    const save = (values: Record<string, string | boolean>) => updateSettingValues(values, { adminId, preserveBlankSecrets: true });

    await t.test("default channel permits public search and exposes no server configuration", async () => {
      assert.deepEqual(await (await route("config")).json(), { enabled: true, fullTextConfigured: false });
      const response = await route("search", { q: "测试" });
      assert.equal(response.status, 200);
      assert.equal((await response.json())[0].id, book);
      assert.equal(response.headers.get("Cache-Control"), "no-store");
      assert.equal(fullTextRequests, 0);
      const logs = await listNovelRequestLogs();
      assert.ok(logs.logs.some(log => log.operation === "search" && log.query === "测试" && log.statusCode === 200));
      assert.ok(logs.logs.some(log => log.operation === "config"));
      assert.equal(JSON.stringify(logs).includes("NOVEL_FULLTEXT_API_TOKEN"), false);
      assert.equal(JSON.stringify(logs).includes("Bearer true"), false);
    });

    await t.test("saved secrets remain strings, masked and audited without their value", async () => {
      await save({ [keys.apiUrl]: base, [keys.apiToken]: "true" });
      assert.equal((await getNovelServerConfig()).fullText?.token, "true");
      assert.equal((await firstRow("SELECT is_secret FROM app_settings WHERE key = ?", [keys.apiToken]))?.is_secret, true);
      assert.equal((await firstRow("SELECT value_preview FROM setting_audit_logs WHERE setting_key = ?", [keys.apiToken]))?.value_preview, "[secret]");
      assert.equal((await getAllSettings({ maskSecrets: true })).find(row => row.key === keys.apiToken)?.value, "");
      await save({ [keys.apiToken]: "" });
      assert.equal((await getNovelServerConfig()).fullText?.token, "true");
      const config = await (await route("config")).json();
      assert.deepEqual(config, { enabled: true, fullTextConfigured: true });
      assert.equal(JSON.stringify(config).includes(base), false);
    });

    await t.test("catalog, chapter reading and EPUB receive the persisted full-text connection", async () => {
      const catalog = await (await route("book", { id: book })).json() as Novel;
      assert.equal(catalog.fullTextConfigured, true);
      assert.equal(catalog.chapters.length, 1);
      const response = await route("chapter", { book, id: chapter });
      assert.equal(response.status, 200);
      const content = await response.json() as NovelChapter;
      assert.equal(content.excerpt, false);
      assert.deepEqual(content.paragraphs, ["完整正文第一段。", "完整正文第二段。"]);
      const exported = await createEpub(catalog, catalog.chapters, new AbortController().signal, () => {}, {
        async chapter(book, id) {
          const response = await route("chapter", { book, id });
          assert.equal(response.status, 200);
          return response.json();
        },
        async font() { throw new Error("Plain full text requires no font requests"); },
      });
      assert.equal(exported.skipped, 0);
      const files = unzipSync(new Uint8Array(await exported.blob.arrayBuffer()));
      const html = strFromU8(files[`chapter-${chapter}.xhtml`]);
      assert.ok(html.includes("完整正文第一段。"));
      assert.equal(html.includes("官网试读片段"), false);
      assert.equal(fullTextRequests, 2);
      const logs = await listNovelRequestLogs();
      assert.ok(logs.logs.some(log => log.operation === "chapter" && log.bookId === book && log.chapterId === chapter && log.statusCode === 200));
      assert.equal(JSON.stringify(logs).includes("完整正文第一段"), false);
      assert.equal(JSON.stringify(logs).includes("Bearer true"), false);
    });

    await t.test("disabling full text ignores environment credentials and retains explicit official excerpts", async () => {
      process.env.NOVEL_FULLTEXT_API_URL = base;
      process.env.NOVEL_FULLTEXT_API_TOKEN = "must-not-be-used";
      await save({ [keys.fullTextEnabled]: false });
      const before = fullTextRequests;
      const response = await route("chapter", { book, id: chapter });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).excerpt, true);
      assert.equal(fullTextRequests, before);
      assert.deepEqual(await (await route("config")).json(), { enabled: true, fullTextConfigured: false });
    });

    await t.test("channel disable blocks every source operation before upstream requests", async () => {
      await save({ [keys.enabled]: false });
      const before = { full: fullTextRequests, official: officialRequests };
      for (const operation of ["search", "book", "chapter", "font"]) {
        const response = await route(operation, { q: "测试", book, id: chapter });
        assert.equal(response.status, 403);
        assert.deepEqual(await response.json(), { error: "novel_channel_disabled" });
        assert.equal(response.headers.get("Cache-Control"), "no-store");
      }
      assert.deepEqual(await (await route("config")).json(), { enabled: false, fullTextConfigured: false });
      assert.deepEqual({ full: fullTextRequests, official: officialRequests }, before);
      const failedLogs = await listNovelRequestLogs({ failedOnly: true });
      assert.ok(failedLogs.logs.some(log => log.operation === "search" && log.statusCode === 403 && log.errorCode === "novel_channel_disabled"));
      await save({ [keys.enabled]: true, [keys.fullTextEnabled]: true });
      assert.equal((await route("chapter", { book, id: chapter })).status, 200);
    });

    await t.test("invalid settings are rejected before any database or audit changes", async () => {
      const before = (await firstRow("SELECT COUNT(*)::integer AS total FROM setting_audit_logs"))?.total;
      const invalidValues: Record<string, string | boolean>[] = [{ [keys.apiUrl]: "http://remote.test" }, { [keys.enabled]: "false" }, { [keys.apiToken]: "secret\nInjected" }];
      for (const values of invalidValues) await assert.rejects(save(values), /invalid_novel_settings/);
      assert.equal((await firstRow("SELECT COUNT(*)::integer AS total FROM setting_audit_logs"))?.total, before);
    });

    await t.test("corrupt and unavailable settings fail closed without outbound requests", async () => {
      const before = fullTextRequests;
      await database.query("UPDATE app_settings SET value_json = '\"false\"'::jsonb WHERE key = $1", [keys.enabled]);
      assert.equal((await route("search", { q: "测试" })).status, 503);
      await save({ [keys.enabled]: true });
      await database.query("ALTER TABLE app_settings RENAME TO novel_test_settings_offline");
      try {
        for (const operation of ["config", "search", "chapter"]) assert.equal((await route(operation, { q: "测试", book, id: chapter })).status, 503);
        assert.equal((await route("unknown")).status, 404);
      } finally { await database.query("ALTER TABLE novel_test_settings_offline RENAME TO app_settings"); }
      assert.equal(fullTextRequests, before);
    });
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await closeDatabase();
    await database.end();
    // Both pools have closed. Let PostgreSQL wait for their disconnects to finish.
    await control.query(`DROP DATABASE ${name}`);
    await control.end();
    for (const [key, value] of Object.entries({ DATABASE_URL: previous.database, NOVEL_FULLTEXT_API_URL: previous.url, NOVEL_FULLTEXT_API_TOKEN: previous.token })) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

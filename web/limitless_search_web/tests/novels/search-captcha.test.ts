import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { Pool } from "pg";
import { NextRequest } from "next/server";
import { closeDatabase, query } from "../../src/lib/admin-db";
import { updateSettingValues } from "../../src/lib/app-settings";
import { checkSearchCaptcha } from "../../src/lib/search-captcha";
import { POST as verify } from "../../src/app/api/search/captcha/route";
import { POST as cloud } from "../../src/app/api/search/route";
import { POST as manga } from "../../src/app/api/manga/search-all/route";
import { POST as singleSource } from "../../src/app/api/manga/search/route";
import { POST as searchDocument } from "../../src/app/api/manga/search-document/route";
import { GET as novel } from "../../src/app/api/novels/[operation]/route";
import { MANGA_SEARCH_ALL_PROTOCOL } from "../../src/lib/manga/search-all";

const controlURL = process.env.NOVEL_TEST_DATABASE_URL;
const keyword = "搜索测试";
const request = (ticket = "", body?: object) => new NextRequest("http://site.test/?q=" + encodeURIComponent(keyword), {
  headers: { Origin: "http://site.test", "Content-Type": "application/json", ...(ticket && { "X-Search-Ticket": ticket }) },
  ...(body && { method: "POST", body: JSON.stringify(body) }),
});
const novels = (ticket = "") => novel(request(ticket), { params: Promise.resolve({ operation: "search" }) });
const proof = (type: string, token = "fixture") => verify(request("", { keyword, type, token }));

test("search verification covers all channels with one provider proof per search", { skip: !controlURL }, async t => {
  const url = new URL(controlURL!);
  assert.equal(url.pathname, "/logs_v2_test_control", "Use a disposable database");
  const control = new Pool({ connectionString: url.href });
  const name = "limitless_search_test_" + randomBytes(10).toString("hex");
  await control.query("CREATE DATABASE " + name);
  const previous = process.env.DATABASE_URL;
  url.pathname = "/" + name;
  process.env.DATABASE_URL = url.href;
  let verified = 0, upstream = 0;
  t.mock.method(globalThis, "fetch", async (input: string, init?: RequestInit) => {
    const target = new URL(input);
    if (target.pathname.endsWith("/siteverify")) {
      verified++;
      const form = new URLSearchParams(String(init?.body));
      assert.equal(form.get("secret"), "fixture-secret");
      if (target.hostname === "api.hcaptcha.com") assert.equal(form.get("sitekey"), "fixture-site");
      return Response.json({ success: form.get("response") === "fixture" });
    }
    upstream++;
    if (target.hostname === "novel.snssdk.com") return Response.json({ code: 0, data: { ret_data: [] } });
    assert.equal(target.pathname, "/api/search");
    assert.deepEqual(JSON.parse(String(init?.body)), { kw: keyword });
    assert.equal(new Headers(init?.headers).has("X-Search-Ticket"), false);
    return Response.json({ code: 0, data: { total: 0 } });
  });
  try {
    await updateSettingValues({ "captcha.provider": "turnstile", "captcha.turnstile.site_key": "fixture-site", "captcha.turnstile.secret_key": "fixture-secret" });
    await t.test("only a verified search starts work", async () => {
      assert.equal((await cloud(request("", { kw: keyword }))).status, 403);
      assert.equal((await manga(request("", { protocol: MANGA_SEARCH_ALL_PROTOCOL, providerId: "dm5", keyword, contentLanguage: "zh" }))).status, 403);
      assert.equal((await singleSource(request("", {}))).status, 403);
      assert.equal((await searchDocument(request("", {}))).status, 403);
      assert.equal((await novels()).status, 403);
      assert.equal(upstream, 0);
      assert.equal(verified, 0);
      assert.equal((await proof("manga", "rejected")).status, 403);
    });
    await t.test("one manga proof authorizes simultaneous sources and is scoped to the submission", async () => {
      const before = verified;
      const response = await proof("manga");
      assert.equal(response.status, 200);
      assert.match(response.headers.get("cache-control")!, /no-store/);
      const { ticket } = await response.json();
      assert.match(ticket, /^[0-9a-f]{64}$/);
      assert.equal((await novels(ticket)).status, 403);
      assert.equal((await checkSearchCaptcha(request(ticket), "manga", "other", "dm5"))?.status, 403);
      const checks = await Promise.all(["dm5", "tuku", "dm5"].map(id => checkSearchCaptcha(request(ticket), "manga", keyword, id)));
      assert.equal(checks.filter(check => !check).length, 2);
      assert.equal(checks[1], null);
      assert.equal(verified, before + 1);
      await query("UPDATE search_captcha_tickets SET expires_at = NOW() - INTERVAL '1 minute'");
      assert.equal((await checkSearchCaptcha(request(ticket), "manga", keyword, "dongman"))?.status, 403);
    });
    await t.test("cloud and optional AI each consume one action without forwarding verification data", async () => {
      const { ticket } = await (await proof("cloud")).json();
      assert.equal((await cloud(request(ticket, { kw: keyword }))).status, 200);
      assert.equal((await cloud(request(ticket, { kw: keyword }))).status, 403);
      assert.equal(await checkSearchCaptcha(request(ticket), "cloud", keyword, "ai"), null);
      assert.equal((await checkSearchCaptcha(request(ticket), "cloud", keyword, "ai"))?.status, 403);
      assert.equal((await cloud(request("", { kw: keyword, captchaToken: "fixture", captchaProvider: "turnstile" }))).status, 200);
    });
    await t.test("hCaptcha novel search, missing configuration and disabled verification", async () => {
      await updateSettingValues({ "captcha.provider": "hcaptcha", "captcha.hcaptcha.site_key": "fixture-site" });
      assert.equal((await proof("novel")).status, 403);
      await updateSettingValues({ "captcha.hcaptcha.secret_key": "fixture-secret" });
      const { ticket } = await (await proof("novel")).json();
      assert.equal((await novels(ticket)).status, 200);
      assert.equal((await novels(ticket)).status, 403);
      await updateSettingValues({ "captcha.provider": "none" });
      assert.equal((await novels()).status, 200);
      assert.equal((await cloud(request("", { kw: keyword }))).status, 200);
    });
  } finally {
    await closeDatabase();
    await control.query("DROP DATABASE " + name);
    await control.end();
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { homeSearchType, homeSearchTypeHref } from "../../src/lib/home-search";
import { NOVEL_SETTING_KEYS as keys, publicNovelConfig, resolveNovelConfig, validFullTextUrl, validNovelSettingValues } from "../../src/lib/novels/settings";

const environment = { url: "http://127.0.0.1:18921", token: "environment-secret" };

test("switching to Fanqie preserves the shared search input and language as an unsubmitted draft", () => {
  const url = new URL(homeSearchTypeHref("novel", "测试 / ?& + 小说", "zh"), "https://site.test");
  assert.equal(url.pathname, "/");
  assert.equal(url.searchParams.get("type"), "novel");
  assert.equal(url.searchParams.get("q"), "测试 / ?& + 小说");
  assert.equal(url.searchParams.get("lang"), "zh");
  assert.equal(url.searchParams.get("draft"), "1");
  assert.equal(url.searchParams.has("sources"), false);
  assert.equal(homeSearchType("novel"), "novel");
});

test("novel defaults enable official search without requiring a full-text service", () => {
  assert.deepEqual(resolveNovelConfig({}), { enabled: true, fullText: null });
  assert.deepEqual(publicNovelConfig(resolveNovelConfig({})), { enabled: true, fullTextConfigured: false });
});

test("environment connections remain compatible with seeded empty settings", () => {
  const config = resolveNovelConfig({ [keys.enabled]: true, [keys.fullTextEnabled]: true, [keys.apiUrl]: "", [keys.apiToken]: "" }, environment);
  assert.deepEqual(config, { enabled: true, fullText: environment });
});

test("clearing a remote URL restores the Compose key even when the saved secret is retained", () => {
  const compose = { url: "http://fanqie-fulltext:18921", token: "local-key" };
  const settings = { [keys.apiUrl]: "", [keys.apiToken]: "old-remote-key" };
  assert.deepEqual(resolveNovelConfig(settings, compose).fullText, compose);
  assert.equal(resolveNovelConfig(settings, {}).fullText, null);
  assert.equal(resolveNovelConfig({ [keys.apiUrl]: "https://other.example.test" }, compose).fullText?.token, undefined);
});

test("saved service connections override environment settings without exposing credentials publicly", () => {
  const fullText = { url: "https://novels.example.test/api/", token: "saved-secret" };
  const config = resolveNovelConfig({ [keys.apiUrl]: fullText.url, [keys.apiToken]: fullText.token }, environment);
  assert.deepEqual(config, { enabled: true, fullText });
  assert.deepEqual(publicNovelConfig(config), { enabled: true, fullTextConfigured: true });
  assert.equal(JSON.stringify(publicNovelConfig(config)).includes(fullText.token), false);
  assert.equal(JSON.stringify(publicNovelConfig(config)).includes(fullText.url), false);
});

test("a custom service URL never inherits the environment service's token", () => {
  assert.deepEqual(resolveNovelConfig({ [keys.apiUrl]: "https://other.example.test" }, environment).fullText, { url: "https://other.example.test", token: undefined });
});

test("disabling either the channel or full-text service overrides environment connections", () => {
  assert.deepEqual(resolveNovelConfig({ [keys.enabled]: false }, environment), { enabled: false, fullText: null });
  assert.deepEqual(resolveNovelConfig({ [keys.fullTextEnabled]: false }, environment), { enabled: true, fullText: null });
});

test("novel URLs allow HTTPS, loopback HTTP and the private Compose service, with no URL credentials or token parameters", () => {
  for (const url of ["", "  ", "https://example.test/base", "http://127.0.0.1:18921", "http://localhost:18921", "http://[::1]:18921", "http://fanqie-fulltext:18921"]) assert.equal(validFullTextUrl(url), true, url);
  for (const url of ["not a URL", "http://example.test", "http://other-internal-service:18921", "file:///tmp/content", "https://user:secret@example.test", "https://example.test/?token=secret", "https://example.test/#secret", "https://" + "x".repeat(2048)]) assert.equal(validFullTextUrl(url), false, url);
  assert.equal(validFullTextUrl(null), false);
});

test("channel settings validate booleans, tokens and keys before persistence", () => {
  for (const values of [{ [keys.enabled]: "false" }, { [keys.fullTextEnabled]: null }, { [keys.apiUrl]: 123 }, { [keys.apiToken]: true }, { [keys.apiToken]: "secret\r\nInjected: value" }, { [keys.apiToken]: "a".repeat(8193) }, { "novel.unrecognized": true }]) {
    assert.equal(validNovelSettingValues(values), false);
    assert.throws(() => resolveNovelConfig(values), /invalid_novel_settings/);
  }
  assert.equal(validNovelSettingValues({ [keys.apiToken]: "true", "unrelated.setting": true }), true);
  assert.equal(resolveNovelConfig({ [keys.apiUrl]: environment.url, [keys.apiToken]: "true" }).fullText?.token, "true");
});

test("invalid environment settings fail explicitly instead of silently selecting another source", () => {
  for (const invalid of [{ url: "http://remote.example.test" }, { ...environment, token: "secret\n" }]) assert.throws(() => resolveNovelConfig({}, invalid), /invalid_novel_settings/);
});

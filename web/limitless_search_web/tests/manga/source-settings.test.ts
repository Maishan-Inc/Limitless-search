import assert from "node:assert/strict";
import test from "node:test";
import { MangaSearchClient } from "../../src/lib/manga/client";
import { MangaRequestError } from "../../src/lib/manga/errors";
import { guardMangaSourceAdapter } from "../../src/lib/manga/source-access";
import { MangaSourceSettingsStore } from "../../src/lib/manga/source-settings-store";
import { blockedMangaSourceConfig, defaultMangaSources, defaultSourcePreferences, effectiveMangaSources, MANGA_SOURCE_PREFERENCES_KEY, parseMangaSourceSettings, parsePublicMangaSourceConfig, parseSourcePreferences, type PublicMangaSourceConfig } from "../../src/lib/manga/source-settings";
import { MANGA_SOURCES, buildSearchRequest } from "../../src/lib/manga/sources";
import { createMangaNodeGateway, mangaNodeConfigured } from "../../src/lib/manga/node-server";
import { createMangaNodeTransport } from "../../src/lib/manga/node-transport";
import { MANGA_NODE_PROTOCOL, nodeSearchPayload } from "../../src/lib/manga/node-protocol";
import { createMangaSourceAdapters } from "../../src/lib/manga/providers";
import { LEGACY_PROVIDER_IDS, PROVIDER_IDS, type MangaItem, type ProviderId, type SearchRequest, type SearchPage } from "../../src/lib/manga/types";
import { MANGA_LOCAL_EVENT, subscribeMangaLocalChanges } from "../../src/lib/manga/local-events";
import { BOOKSHELF_KEY, MANGA_HISTORY_KEY, setBookshelfItem, saveMangaHistory, mangaHistoryKey, removeBookshelfItem } from "../../src/lib/manga/library-storage";
import { READER_PROGRESS_KEY, writeProgress } from "../../src/lib/manga/reader-storage";
import { MangaDownloadQueue } from "../../src/lib/manga/download/queue";
import { DEFAULT_DOWNLOAD_OPTIONS } from "../../src/lib/manga/download/limits";
import type { DownloadPlan } from "../../src/lib/manga/download/types";
import { mangaAdminSameOrigin } from "../../src/lib/manga/admin-origin";

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const errorCode = (error: unknown) => (error as MangaRequestError).diagnostic?.code;
const config = (): PublicMangaSourceConfig => ({ ...defaultMangaSources(), policyState: "default", revision: null, nodeState: "configured" });
function storage() { const data = new Map<string, string>(); return { data, getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } }; }
const keyword: SearchRequest = { keyword: "原始关键词", pagination: { kind: "page", page: 1 } };
const response = (id: ProviderId): SearchPage => ({ providerId: id, match: "source_search", items: [{ providerId: id, itemId: "/原始/作品%2F/🌊/", sourceId: "原始/编号", title: "同名作品🌊", sourceUrl: MANGA_SOURCES.find(s => s.id === id)!.origin + "/work/" }], pagination: { current: keyword.pagination, next: null, hasMore: false } });

test("administrator writes use the incoming host despite Next internal URL normalization and reject foreign origins", () => {
  const request = (origin: string | undefined, extra: Record<string, string> = {}) => new Request("http://localhost:47828/api/admin/settings", { headers: { Host: "127.0.0.1:47828", ...(origin ? { Origin: origin } : {}), ...extra } });
  assert.equal(mangaAdminSameOrigin(request("http://127.0.0.1:47828")), true);
  for (const origin of [undefined, "null", "http://localhost:47828", "https://127.0.0.1:47828", "http://127.0.0.1:47828/", "https://foreign.invalid"]) assert.equal(mangaAdminSameOrigin(request(origin)), false);
  assert.equal(mangaAdminSameOrigin(request("http://127.0.0.1:47828", { "Sec-Fetch-Site": "cross-site" })), false);
  assert.equal(mangaAdminSameOrigin(request("https://foreign.invalid", { "X-Forwarded-Host": "foreign.invalid", "X-Forwarded-Proto": "https" })), false);
  assert.equal(mangaAdminSameOrigin(new Request("https://internal.invalid/api/admin/settings", { headers: { Host: "search.example.test", Origin: "https://search.example.test" } })), true);
});

test("administrator writes behind an HTTPS proxy use only the explicitly configured public origin", () => {
  const request = (origin: string | undefined, extra: Record<string, string> = {}) => new Request("http://localhost:47825/api/admin/settings", { headers: { Host: "localhost:47825", ...(origin ? { Origin: origin } : {}), ...extra } });
  const site = "https://search.example.test";
  assert.equal(mangaAdminSameOrigin(request(site), site), true);
  assert.equal(mangaAdminSameOrigin(request(site), site + "/"), true);
  for (const origin of [undefined, "null", "http://localhost:47825", "http://search.example.test", "https://foreign.invalid"]) assert.equal(mangaAdminSameOrigin(request(origin), site), false);
  assert.equal(mangaAdminSameOrigin(request(site, { "Sec-Fetch-Site": "cross-site" }), site), false);
  assert.equal(mangaAdminSameOrigin(request("https://foreign.invalid", { "X-Forwarded-Host": "foreign.invalid", "X-Forwarded-Proto": "https" }), site), false);
  for (const invalid of ["not-a-url", "https://user:pass@search.example.test", site + "/path", site + "?query=1", site + "#fragment", "file://search.example.test/"]) assert.equal(mangaAdminSameOrigin(request(site), invalid), false);
});

test("global configuration accepts only one boolean per fixed WWW source and an exact permutation", () => {
  assert.deepEqual(parseMangaSourceSettings(defaultMangaSources()), defaultMangaSources());
  const reversed = { version: 1, sources: defaultMangaSources().sources.reverse().map(s => ({ ...s, enabled: false })) };
  assert.deepEqual(parseMangaSourceSettings(reversed), reversed);
  for (const value of [null, [], {}, { ...reversed, version: "1" }, { ...reversed, secret: "not-public" }, { ...reversed, sources: reversed.sources.slice(1) }, { ...reversed, sources: [...reversed.sources.slice(1), reversed.sources[1]] }, { ...reversed, sources: reversed.sources.map(s => ({ ...s, enabled: "false" })) }, { ...reversed, sources: reversed.sources.map(s => ({ ...s, origin: "https://mirror.invalid" })) }, { ...reversed, sources: reversed.sources.map(s => ({ ...s, providerId: s.providerId === "tuku" ? "seventh" : s.providerId })) }]) assert.equal(parseMangaSourceSettings(value), null);
  assert.deepEqual(MANGA_SOURCES.filter(s => (LEGACY_PROVIDER_IDS as readonly string[]).includes(s.id)).map(s => s.origin), ["https://www.tuku.cc", "https://www.dm5.com", "https://www.dumanwu.com", "https://www.rumanhua.org", "https://www.manben.com", "https://www.manhuagui.com"]);
});
test("administrator disable wins over local enable; local order changes presentation alone", () => {
  const global = config(); global.sources.find(s => s.providerId === "dm5")!.enabled = false;
  const local = { ...defaultSourcePreferences(), enabled: { dm5: true, tuku: false }, order: [...PROVIDER_IDS].reverse() };
  const before = JSON.stringify({ global, local }); const effective = effectiveMangaSources(global, local);
  assert.deepEqual(effective.map(s => s.id), [...PROVIDER_IDS].reverse()); assert.equal(effective.find(s => s.id === "dm5")!.enabled, false); assert.equal(effective.find(s => s.id === "tuku")!.enabled, false); assert.equal(effective.find(s => s.id === "manben")!.enabled, true); assert.equal(JSON.stringify({ global, local }), before);
});
test("administrator-managed runtime ignores old local switches and order but still cancels newly disabled work", async () => {
  const s = storage(), global = config();
  const raw = JSON.stringify({ ...defaultSourcePreferences(), enabled: { tuku: false, dm5: true }, order: [...PROVIDER_IDS].reverse() });
  s.setItem(MANGA_SOURCE_PREFERENCES_KEY, raw);
  global.sources.find(source => source.providerId === "dm5")!.enabled = false;
  const store = new MangaSourceSettingsStore(async () => structuredClone(global), () => s, undefined, false);
  await store.refresh();
  assert.deepEqual(store.snapshot().sources.map(source => source.id), global.sources.map(source => source.providerId));
  assert.equal(store.snapshot().sources.find(source => source.id === "tuku")!.enabled, true);
  assert.equal(store.snapshot().sources.find(source => source.id === "dm5")!.enabled, false);
  await assert.rejects(store.run("dm5", "search", new AbortController().signal, async () => { throw new Error("disabled work must not start"); }), error => errorCode(error) === "SOURCE_DISABLED");
  let activeSignal!: AbortSignal;
  const cancelled = assert.rejects(store.run("tuku", "search", new AbortController().signal, signal => {
    activeSignal = signal;
    return new Promise(() => {});
  }), error => errorCode(error) === "SOURCE_DISABLED");
  await tick();
  global.sources.find(source => source.providerId === "tuku")!.enabled = false;
  await store.refresh();
  await cancelled;
  assert.equal(activeSignal.aborted, true);
  assert.equal(store.stats().active, 0);
  assert.equal(s.getItem(MANGA_SOURCE_PREFERENCES_KEY), raw);
});
test("public configuration rejects secret/target fields and never enables an unknown policy", () => {
  assert.deepEqual(parsePublicMangaSourceConfig(config()), config());
  for (const value of [{ ...config(), MANGA_NODE_KEY: "server-only" }, { ...config(), nodeUrl: "https://private.invalid" }, { ...config(), revision: "bad\nvalue" }, { ...config(), nodeState: "connected" }, { ...config(), policyState: "invalid" }]) assert.equal(parsePublicMangaSourceConfig(value), null);
  assert.ok(effectiveMangaSources(blockedMangaSourceConfig("unavailable"), defaultSourcePreferences()).every(s => !s.enabled));
});
test("malformed, oversized and future local versions retain raw storage until explicit reset", async () => {
  const s = storage(); const store = new MangaSourceSettingsStore(async () => config(), () => s); await store.refresh();
  for (const raw of ["broken", "null", JSON.stringify({ version: 2, enabled: {}, order: null }), JSON.stringify({ version: 1, enabled: { unknown: true }, order: null }), JSON.stringify({ version: 1, enabled: {}, order: ["tuku"] }), JSON.stringify({ version: 1, enabled: {}, order: null, secret: "not-accepted" }), " ".repeat(4097)]) {
    s.setItem(MANGA_SOURCE_PREFERENCES_KEY, raw); store.reloadLocal(); assert.notEqual(store.snapshot().local.status, "ready"); assert.equal(store.updateLocal(v => ({ ...v, enabled: { tuku: false } })).ok, false); assert.equal(s.getItem(MANGA_SOURCE_PREFERENCES_KEY), raw);
  }
  assert.equal(store.resetLocal().ok, true); assert.deepEqual(parseSourcePreferences(s.getItem(MANGA_SOURCE_PREFERENCES_KEY)).value, defaultSourcePreferences());
});
test("quota failure does not claim a saved preference or change current activation", async () => {
  const s = storage(); const store = new MangaSourceSettingsStore(async () => config(), () => ({ ...s, setItem: () => { throw new DOMException("controlled quota", "QuotaExceededError"); } })); await store.refresh();
  assert.deepEqual(store.updateLocal(v => ({ ...v, enabled: { tuku: false } })), { ok: false, reason: "quota" }); assert.equal(store.snapshot().sources[0].enabled, true); assert.equal(s.getItem(MANGA_SOURCE_PREFERENCES_KEY), null);
});
test("same-origin tab events apply local switches without restarting any source request", async () => {
  const s = storage(), surface = new EventTarget(); const first = new MangaSourceSettingsStore(async () => config(), () => s), second = new MangaSourceSettingsStore(async () => config(), () => s);
  await Promise.all([first.refresh(), second.refresh()]);
  const unsubscribe = subscribeMangaLocalChanges(surface, [MANGA_SOURCE_PREFERENCES_KEY], second.reloadLocal);
  first.updateLocal(v => ({ ...v, enabled: { dm5: false } })); surface.dispatchEvent(Object.assign(new Event("storage"), { key: MANGA_SOURCE_PREFERENCES_KEY })); assert.equal(second.snapshot().sources.find(s => s.id === "dm5")!.enabled, false);
  first.updateLocal(v => ({ ...v, enabled: { ...v.enabled, tuku: false } })); surface.dispatchEvent(new CustomEvent(MANGA_LOCAL_EVENT, { detail: { key: MANGA_SOURCE_PREFERENCES_KEY } })); assert.equal(second.snapshot().sources.find(s => s.id === "tuku")!.enabled, false); assert.equal(second.stats().active, 0);
  unsubscribe(); first.resetLocal(); surface.dispatchEvent(Object.assign(new Event("storage"), { key: MANGA_SOURCE_PREFERENCES_KEY })); assert.equal(second.snapshot().sources[0].enabled, false);
});
test("a configuration-change event during an older fetch forces a fresh read afterwards", async () => {
  const s = storage(); let release!: (v: PublicMangaSourceConfig) => void, reads = 0;
  const next = config(); next.sources[0].enabled = false;
  const store = new MangaSourceSettingsStore(async () => ++reads === 1 ? new Promise(resolve => { release = resolve; }) : next, () => s);
  const older = store.refresh(); await tick(); const update = store.invalidate(); release(config()); await older; await update;
  assert.equal(reads, 2); assert.equal(store.snapshot().sources[0].enabled, false);
});
test("unavailable global reads fail closed; recovery changes permission but starts no work", async () => {
  const s = storage(); let unavailable = false, calls = 0;
  const store = new MangaSourceSettingsStore(async () => { if (unavailable) throw new Error("private database detail"); return config(); }, () => s); await store.refresh();
  unavailable = true; await store.refresh(); await assert.rejects(store.run("tuku", "detail", new AbortController().signal, async () => { calls++; return 1; }), e => errorCode(e) === "SOURCE_CONFIG_UNAVAILABLE"); assert.equal(calls, 0);
  unavailable = false; await store.refresh(); assert.equal(calls, 0); assert.equal(store.snapshot().sources[0].enabled, true); assert.ok(!JSON.stringify(store.snapshot()).includes("private database detail"));
});
test("local disable gates cache hits and restore preserves original results without automatic refetch", async () => {
  const s = storage(); const store = new MangaSourceSettingsStore(async () => config(), () => s); await store.refresh(); let calls = 0;
  const client = new MangaSearchClient({ sourceAccess: store, adapters: [{ providerId: "tuku", search: async () => { calls++; return response("tuku"); } }] });
  const original = await client.searchSource("tuku", keyword); assert.equal(calls, 1); store.updateLocal(v => ({ ...v, enabled: { tuku: false } }));
  const blocked = await client.searchSource("tuku", keyword); assert.equal(blocked.error?.code, "SOURCE_DISABLED"); assert.equal(blocked.data, undefined); assert.equal(calls, 1);
  store.resetLocal(); assert.equal(calls, 1); const resumed = await client.searchSource("tuku", keyword); assert.equal(resumed.fromCache, true); assert.deepEqual(resumed.data, original.data); assert.equal(calls, 1);
});
test("disabling one source aborts active and queued work, ignores late responses and keeps other source results", async () => {
  const s = storage(), store = new MangaSourceSettingsStore(async () => config(), () => s); await store.refresh(); let aborted = false, finish!: (page: SearchPage) => void, otherCalls = 0;
  const client = new MangaSearchClient({ concurrency: 1, sourceAccess: store, adapters: [{ providerId: "tuku", search: async (_r, { signal }) => { signal.addEventListener("abort", () => { aborted = true; }); return new Promise(resolve => { finish = resolve; }); } }, { providerId: "dm5", search: async () => { otherCalls++; return response("dm5"); } }] });
  const active = client.searchSource("tuku", keyword), queued = client.searchSource("tuku", { ...keyword, keyword: "queued" }), other = client.searchSource("dm5", keyword); await tick();
  store.updateLocal(v => ({ ...v, enabled: { tuku: false } })); assert.equal((await active).error?.code, "SOURCE_DISABLED"); assert.equal((await queued).error?.code, "SOURCE_DISABLED"); assert.equal(aborted, true);
  finish(response("tuku")); const result = await other; assert.equal(result.state, "success"); assert.equal(otherCalls, 1); await tick(); assert.equal(store.stats().active, 0);
});
test("factory wrappers preserve metadata and apply policy before every original operation", async () => {
  const s = storage(), store = new MangaSourceSettingsStore(async () => config(), () => s); await store.refresh(); store.updateLocal(v => ({ ...v, enabled: { tuku: false } })); let calls = 0;
  const adapters = createMangaSourceAdapters({ transport: { text: async () => { calls++; throw new Error("must not fetch"); }, bytes: async () => { calls++; throw new Error("must not fetch"); } } }); const adapter = guardMangaSourceAdapter(adapters[0], store), identity = { providerId: "tuku" as const, itemId: "/原始/作品🌊/", chapterId: "/原始/章🌊/" }, signal = new AbortController().signal;
  for (const work of [() => adapter.search(keyword, { signal }), () => adapter.suggest(keyword, { signal }), () => adapter.detail(identity, { signal }), () => adapter.catalog(identity, keyword.pagination, { signal }), () => adapter.chapterImages(identity, { signal }), () => adapter.imageBytes({ ...identity, imageId: "原图/🌊", pageIndex: 0, url: "https://media.invalid/1.png", address: { kind: "unknown" } }, { signal })]) await assert.rejects(work(), e => errorCode(e) === "SOURCE_DISABLED");
  assert.equal(calls, 0); assert.equal(adapter.providerId, adapters[0].providerId); assert.deepEqual(adapter.operationAccessPaths, adapters[0].operationAccessPaths);
});
test("source preference reset and reorder cannot delete or rewrite cross-source local identities", async () => {
  const s = storage(), store = new MangaSourceSettingsStore(async () => config(), () => s); await store.refresh();
  const items: MangaItem[] = ["dm5", "tuku"].map(id => ({ ...response(id as ProviderId).items[0], title: "同名原始标题🌊" }));
  for (const item of items) { setBookshelfItem(s, item, true); writeProgress(s, { version: 1, ...item, chapterId: "/章/Unicode🌊/", imageId: "原图/1", pageIndex: 0, pageCount: 1, offset: .4, updatedAt: Date.now() }); }
  saveMangaHistory(s, { keyword: "原始查询", providers: ["dm5", "tuku"], pages: {} }); const keys = [BOOKSHELF_KEY, READER_PROGRESS_KEY, MANGA_HISTORY_KEY], before = keys.map(s.getItem);
  store.updateLocal(v => ({ ...v, enabled: { dm5: false }, order: [...PROVIDER_IDS].reverse() })); store.resetLocal(); assert.deepEqual(keys.map(s.getItem), before);
  const preference = s.getItem(MANGA_SOURCE_PREFERENCES_KEY); removeBookshelfItem(s, items[0]); assert.equal(s.getItem(MANGA_SOURCE_PREFERENCES_KEY), preference); assert.equal(s.getItem(READER_PROGRESS_KEY), before[1]); assert.equal(s.getItem(MANGA_HISTORY_KEY), before[2]);
  assert.equal(mangaHistoryKey({ category: "manga", keyword: "同名", providers: ["dm5", "tuku"] }), mangaHistoryKey({ category: "manga", keyword: "同名", providers: ["tuku", "dm5"] }));
});
test("settings watcher references are released and an aborted readiness wait never begins source work", async () => {
  const s = storage(); let stopped = 0, watches = 0, resolve!: (v: PublicMangaSourceConfig) => void, calls = 0;
  const store = new MangaSourceSettingsStore(async () => new Promise(r => { resolve = r; }), () => s, () => { watches++; return () => { stopped++; }; });
  const first = store.retain(), second = store.retain(); await tick(); const controller = new AbortController(), pending = store.run("dm5", "detail", controller.signal, async () => { calls++; return 1; }); controller.abort(new DOMException("cancel", "AbortError")); await assert.rejects(pending); resolve(config()); await tick(); first(); second(); second(); await tick(); assert.equal(watches, 1); assert.equal(stopped, 1); assert.equal(calls, 0); assert.equal(store.stats().users, 0);
});
test("page subscription handoff preserves an in-flight config read and does not deny the next page", async () => {
  const s = storage(); let resolve!: (value: PublicMangaSourceConfig) => void, reads = 0, stops = 0;
  const store = new MangaSourceSettingsStore(async signal => { reads++; return new Promise(r => { resolve = value => { assert.equal(signal.aborted, false); r(value); }; }); }, () => s, () => () => { stops++; });
  const oldPage = store.retain(); await tick(); oldPage(); const nextPage = store.retain();
  await tick(); assert.equal(stops, 0); assert.equal(reads, 1); resolve(config()); await store.refresh();
  assert.equal(await store.run("dm5", "detail", new AbortController().signal, async () => "original-identity"), "original-identity");
  nextPage(); await tick(); assert.equal(stops, 1); assert.equal(store.stats().users, 0); assert.equal(store.stats().configRequest, false);
});
test("intentional config release keeps prior policy and a later subscription starts a fresh read", async () => {
  const s = storage(); let hold = false, reads = 0, lastSignal!: AbortSignal;
  const store = new MangaSourceSettingsStore(async signal => { reads++; lastSignal = signal; return hold ? new Promise(() => {}) : config(); }, () => s);
  const first = store.retain(); await store.refresh(); const before = store.snapshot().global; hold = true; const pending = store.refresh(); await tick(); first(); await pending;
  assert.equal(lastSignal.aborted, true); assert.deepEqual(store.snapshot().global, before); assert.equal(store.stats().configRequest, false);
  hold = false; const next = store.retain(); await store.refresh(); assert.equal(reads, 3); assert.equal(store.snapshot().global.policyState, "default"); next(); await tick();
});
test("source cancellation leaves other queue records intact and prevents disabled task admission", async () => {
  const s = storage(), store = new MangaSourceSettingsStore(async () => config(), () => s); await store.refresh();
  const queue = new MangaDownloadQueue({ sourcePermission: id => store.denied(id, "zip"), operation: (_id, _op, signal, work) => work(signal), adapter: id => ({ providerId: id, search: async () => response(id), detail: async () => new Promise(() => {}), catalog: async () => new Promise(() => {}), chapterImages: async () => new Promise(() => {}), imageBytes: async () => new Promise(() => {}) }), packer: () => { throw new Error("not reached"); }, sink: async () => { throw new Error("not reached"); }, saveBlob: async () => {}, origin: "https://test.invalid" });
  const plan = (id: ProviderId, suffix: string): DownloadPlan => { const item = { ...response(id).items[0], itemId: "/work/" + suffix }, chapter = { providerId: id, itemId: item.itemId, chapterId: "/chapter/🌊/", sourceOrder: 0, sectionId: "main", kind: "main" as const, access: "public" as const, title: "原章", sourceUrl: MANGA_SOURCES.find(s => s.id === id)!.origin + "/chapter/" }; return { item, chapters: [chapter], catalog: { providerId: id, itemId: item.itemId, sections: [{ sectionId: "main", title: "正篇", kind: "main", chapters: [chapter] }], pagination: { current: keyword.pagination, next: null, hasMore: false }, completeness: "complete" }, options: { ...DEFAULT_DOWNLOAD_OPTIONS } }; };
  const first = queue.add(plan("dm5", "first")), second = queue.add(plan("dm5", "second")), other = queue.add(plan("tuku", "other")); await tick();
  store.updateLocal(v => ({ ...v, enabled: { dm5: false } })); queue.cancelSource("dm5", store.denied("dm5", "zip")!); await tick();
  assert.equal(queue.snapshot().find(t => t.id === first)!.state, "cancelled"); assert.equal(queue.snapshot().find(t => t.id === second)!.error?.error?.code, "SOURCE_DISABLED"); assert.notEqual(queue.snapshot().find(t => t.id === other)!.state, "cancelled"); assert.throws(() => queue.add(plan("dm5", "new")), e => errorCode(e) === "SOURCE_DISABLED"); queue.dispose(); await tick();
});
const env = { MANGA_NODE_URL: "https://node.example.test", MANGA_NODE_KEY: "K".repeat(43), MANGA_SITE_ORIGIN: "https://search.example.test", NODE_ENV: "production" };
const request = (kind: string, body: unknown, signal?: AbortSignal) => new Request(`${env.MANGA_SITE_ORIGIN}/api/manga/${kind}`, { method: "POST", headers: { Origin: env.MANGA_SITE_ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
test("gateway checks current administrator permission before search, source document and image bytes outbound", async () => {
  let calls = 0; const fetcher: typeof fetch = async () => { calls++; throw new Error("must not fetch"); };
  const bodies = { "search-document": nodeSearchPayload("tuku", keyword), "source-document": { protocol: MANGA_NODE_PROTOCOL, providerId: "tuku", operation: "detail", itemId: "/manga-68201/" }, "image-bytes": { protocol: MANGA_NODE_PROTOCOL, providerId: "tuku", itemId: "/manga-68201/", chapterId: "/chapter660224/", pageIndex: 0, expectedPages: 18 } };
  for (const [kind, body] of Object.entries(bodies)) {
    for (const decision of ["source_disabled", "source_config_unavailable"] as const) { const gateway = createMangaNodeGateway(() => env, fetcher, kind as keyof typeof bodies, async id => { assert.equal(id, "tuku"); return decision; }); const result = await gateway(request(kind, body)); assert.equal(result.status, decision === "source_disabled" ? 403 : 503); assert.equal((await result.json()).error, decision); }
  }
  assert.equal(calls, 0); assert.equal(mangaNodeConfigured(env), true); assert.equal(mangaNodeConfigured({ ...env, MANGA_NODE_URL: "http://localhost:9999" }), false);
});
test("browser transport preserves distinct policy failures without receiving node credentials", async () => {
  for (const [error, expected] of [["source_disabled", "SOURCE_DISABLED"], ["source_config_unavailable", "SOURCE_CONFIG_UNAVAILABLE"]]) {
    const transport = createMangaNodeTransport(async (_url, init) => { assert.equal(new Headers(init?.headers).has("Authorization"), false); return Response.json({ error }, { status: error === "source_disabled" ? 403 : 503 }); }); await assert.rejects(transport.searchDocument("tuku", keyword, new AbortController().signal), e => errorCode(e) === expected);
  }
});
test("server admission uses the latest setting on every request; an already admitted request remains caller-cancellable", async () => {
  let enabled = true, finish!: (value: Response) => void, calls = 0, aborted = false;
  const document = { protocol: MANGA_NODE_PROTOCOL, providerId: "tuku", sourceUrl: buildSearchRequest("tuku", keyword).url, contentType: "text/html", document: "<html>controlled evidence only</html>", fetchedAt: new Date().toISOString() };
  const gateway = createMangaNodeGateway(() => env, async (_url, init) => { calls++; init?.signal?.addEventListener("abort", () => { aborted = true; }); return new Promise(r => { finish = r; }); }, "search-document", async () => enabled ? "allowed" : "source_disabled");
  const controller = new AbortController(), admitted = gateway(request("search-document", nodeSearchPayload("tuku", keyword), controller.signal)); await tick(); enabled = false;
  assert.equal((await gateway(request("search-document", nodeSearchPayload("tuku", keyword)))).status, 403); assert.equal(calls, 1); controller.abort(); finish(Response.json(document)); assert.equal((await admitted).status, 408); assert.equal(aborted, true);
});

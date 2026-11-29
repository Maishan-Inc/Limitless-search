import test from "node:test";
import assert from "node:assert/strict";
import { BOOKSHELF_KEY, MANGA_HISTORY_KEY, LIBRARY_LIMITS, readBookshelf, readMangaHistory, setBookshelfItem, removeBookshelfItem, saveMangaHistory, removeMangaHistory, clearMangaLocalRecords, cleanMangaLocalRecords, submittedMangaQuery, mangaHistoryContext, mangaHistoryKey, bookshelfItem, type MangaHistoryRecord } from "../../src/lib/manga/library-storage";
import { checkProgressResume, READER_PROGRESS_KEY, readProgress, writeProgress, validLocalId, validProgress, ProgressWriter, type ReadingProgress, type LocalStorageLike } from "../../src/lib/manga/reader-storage";
import { MANGA_LOCAL_EVENT, subscribeMangaLocalChanges, withMangaLocalLock } from "../../src/lib/manga/local-events";
import { sameOriginalItem, verifyBookshelfItem } from "../../src/lib/manga/library-validation";
import { MangaRequestSemaphore } from "../../src/lib/manga/client";
import { encodeItemId, mangaBasePath, mangaBookshelfHref, mangaReaderHref, parseMangaRoute } from "../../src/lib/manga/routes";
import { cardElementId } from "../../src/lib/manga/browse-position";
import type { MangaItem, MangaImage, ChapterCatalog, MangaAdapter, Operation, ChapterImages } from "../../src/lib/manga/types";

const now = Date.now(), pause = (ms = 15) => new Promise(resolve => setTimeout(resolve, ms));
function storage() {
  const records = new Map<string, string>();
  const instance: LocalStorageLike = { getItem: key => records.get(key) ?? null, setItem: (key, value) => { records.set(key, value); } };
  return { instance, records };
}
const item = (changes: Partial<MangaItem> = {}): MangaItem => ({ providerId: "dm5", itemId: "/原始/作品%2F/😊/", sourceId: "source/源", title: "同名作品", sourceUrl: "https://www.dm5.com/manhua-work/", coverUrl: "https://media.example.test/original.png", ...changes });
const progress = (changes: Partial<ReadingProgress> = {}): ReadingProgress => ({ version: 1, ...item(), chapterId: "/原章/百分%/第一章/", imageId: "原图/第6页", pageIndex: 5, pageCount: 12, offset: .42, updatedAt: now, ...changes });
const images = (): MangaImage[] => Array.from({ length: 12 }, (_, pageIndex) => ({ providerId: "dm5", itemId: item().itemId, chapterId: progress().chapterId, imageId: pageIndex === 5 ? progress().imageId : `原图/${pageIndex}`, pageIndex, url: `https://media.example.test/${pageIndex}.png`, address: { kind: "unknown" } }));
const history = (changes: Partial<MangaHistoryRecord> = {}): MangaHistoryRecord => ({ category: "manga", keyword: "原始关键词", providers: ["dm5"], submittedAt: now, ...changes });
const saveHistory = (s: LocalStorageLike, keyword: string, providers: MangaHistoryRecord["providers"] = ["dm5"], at = now) => saveMangaHistory(s, { keyword, providers, pages: {} }, at);

test("bookshelf uses original provider/item keys, retains Unicode and source IDs, and favorites are idempotent", () => {
  const { instance: s } = storage();
  assert.deepEqual(setBookshelfItem(s, item(), true, now), { ok: true });
  assert.deepEqual(setBookshelfItem(s, item(), true, now + 1), { ok: true });
  assert.equal(readBookshelf(s).records.length, 1); assert.equal(readBookshelf(s).records[0].addedAt, now);
  assert.deepEqual(readBookshelf(s).records[0].item, item());
  setBookshelfItem(s, item({ providerId: "tuku", sourceUrl: "https://www.tuku.cc/manga-1/" }), true);
  assert.equal(readBookshelf(s).records.length, 2); removeBookshelfItem(s, item());
  assert.equal(readBookshelf(s).records[0].item.providerId, "tuku");
  assert.deepEqual(removeBookshelfItem(s, item()), { ok: true }); assert.equal(readBookshelf(s).records.length, 1);
});

test("different original source IDs never share favorites, progress or card anchors even on the same canonical route", () => {
  const { instance: s } = storage(), first = item(), second = item({ sourceId: "另一个/源😊" }), absent = item({ sourceId: undefined });
  for (const original of [first, second, absent]) { setBookshelfItem(s, original, true); writeProgress(s, progress({ sourceId: original.sourceId })); }
  assert.equal(readBookshelf(s).records.length, 3);
  assert.equal(new Set([first, second, absent].map(cardElementId)).size, 3);
  for (const original of [first, second, absent]) assert.equal(readProgress(s, original, original.sourceId)?.sourceId, original.sourceId);
  const before = s.getItem(READER_PROGRESS_KEY); removeBookshelfItem(s, second);
  assert.deepEqual(readBookshelf(s).records.map(r => r.item.sourceId), [undefined, first.sourceId]); assert.equal(s.getItem(READER_PROGRESS_KEY), before);
});

test("a stale tab cannot delete unsupported-version storage without the explicit cleanup or confirmed clear action", () => {
  const { instance: s } = storage(), oldShelf = JSON.stringify({ version: 9, records: [{ item: item(), addedAt: now }] }), oldHistory = JSON.stringify({ version: 9, records: [history()] });
  s.setItem(BOOKSHELF_KEY, oldShelf); s.setItem(MANGA_HISTORY_KEY, oldHistory);
  assert.deepEqual(removeBookshelfItem(s, item()), { ok: false, reason: "old_version" }); assert.equal(s.getItem(BOOKSHELF_KEY), oldShelf);
  assert.deepEqual(removeMangaHistory(s, history()), { ok: false, reason: "old_version" }); assert.equal(s.getItem(MANGA_HISTORY_KEY), oldHistory);
  assert.equal(cleanMangaLocalRecords(s, "bookshelf").ok, true); assert.equal(readBookshelf(s).status, "ready"); assert.equal(s.getItem(MANGA_HISTORY_KEY), oldHistory);
});

test("stored identities must survive original route encoding; URLs and metadata are bounded without executing content", () => {
  for (const id of ["/斜杠/😊/百分%/", "item:原始", "a%2Fb"]) assert.equal(validLocalId(id, true), true);
  for (const id of ["", "\u0000", "a\n", "\ud800", "a".repeat(8193)]) assert.equal(validLocalId(id, true), false);
  assert.equal(validLocalId("界".repeat(3000), true), false); // exceeds the existing route byte budget
  for (const value of [item({ sourceUrl: "http://www.dm5.com/work/" }), item({ sourceUrl: "https://www.tuku.cc/work/" }), item({ sourceUrl: "https://user:secret@www.dm5.com/work/" }), item({ title: "x".repeat(501) }), { ...item(), providerId: "unknown" }, item({ sourceId: "bad\n" })]) assert.equal(bookshelfItem(value), undefined);
  assert.equal(bookshelfItem(item({ coverUrl: "javascript:alert(1)" }))?.coverUrl, undefined);
  const withExtras = { ...item({ title: "<script>untrusted</script>" }), cookie: "not-saved", chapters: [{ chapterId: "not-saved" }], progress: progress() };
  assert.deepEqual(Object.keys(bookshelfItem(withExtras)!).sort(), ["coverUrl", "itemId", "providerId", "sourceId", "sourceUrl", "title"]);
});

test("bad JSON, old versions and individual corrupt shelf records are safe and do not change storage on read", () => {
  const { instance: s } = storage();
  for (const raw of ["broken", "null", "[]", "{}"]) { s.setItem(BOOKSHELF_KEY, raw); assert.deepEqual(readBookshelf(s).records, []); assert.equal(s.getItem(BOOKSHELF_KEY), raw); }
  const old = JSON.stringify({ version: 2, records: [{ item: item(), addedAt: now }] }); s.setItem(BOOKSHELF_KEY, old);
  assert.equal(readBookshelf(s).status, "old_version"); assert.deepEqual(setBookshelfItem(s, item(), true), { ok: false, reason: "old_version" }); assert.equal(s.getItem(BOOKSHELF_KEY), old);
  s.setItem(BOOKSHELF_KEY, JSON.stringify({ version: 1, records: [null, { item: item(), addedAt: now }, { item: { ...item(), providerId: "unknown" }, addedAt: now }, { item: item(), addedAt: now }] }));
  const view = readBookshelf(s); assert.equal(view.records.length, 1); assert.equal(view.discarded, 3); assert.equal(view.status, "damaged");
  assert.deepEqual(cleanMangaLocalRecords(s, "bookshelf"), { ok: true }); assert.equal(readBookshelf(s).status, "ready");
});

test("sixty favorites are retained; capacity refusal is atomic and never evicts a favorite", () => {
  const { instance: s } = storage();
  for (let n = 0; n < LIBRARY_LIMITS.shelf; n++) assert.equal(setBookshelfItem(s, item({ itemId: `item/${n}` }), true).ok, true);
  const before = s.getItem(BOOKSHELF_KEY); assert.deepEqual(setBookshelfItem(s, item({ itemId: "extra" }), true), { ok: false, reason: "full" }); assert.equal(s.getItem(BOOKSHELF_KEY), before);
  setBookshelfItem(s, item({ itemId: "item/0" }), true); assert.equal(readBookshelf(s).records.length, 60);
  removeBookshelfItem(s, item({ itemId: "item/0" })); assert.equal(setBookshelfItem(s, item({ itemId: "extra" }), true).ok, true);
});

test("shelf byte budget, quota exhaustion and unavailable storage do not report a false save", () => {
  const { instance: s } = storage(); let full = false;
  for (let n = 0; n < 60; n++) {
    const longId = `item/${n}/` + "a".repeat(5000), before = s.getItem(BOOKSHELF_KEY);
    const result = setBookshelfItem(s, item({ itemId: longId, sourceId: "s".repeat(8192), sourceUrl: "https://www.dm5.com/" + longId }), true);
    if (!result.ok) { assert.equal(result.reason, "full"); assert.equal(s.getItem(BOOKSHELF_KEY), before); full = true; break; }
  }
  assert.equal(full, true); assert.ok(new TextEncoder().encode(s.getItem(BOOKSHELF_KEY)!).length <= LIBRARY_LIMITS.shelfBytes);
  const denied = { getItem: () => { throw new DOMException("denied", "SecurityError"); }, setItem: () => { throw Error(); } };
  assert.equal(readBookshelf(denied).status, "unavailable"); assert.deepEqual(setBookshelfItem(denied, item(), true), { ok: false, reason: "unavailable" });
  const quota = { ...s, setItem: () => { throw new DOMException("full", "QuotaExceededError"); } }, before = s.getItem(BOOKSHELF_KEY);
  assert.deepEqual(removeBookshelfItem(quota, readBookshelf(s).records[0].item), { ok: false, reason: "quota" }); assert.equal(s.getItem(BOOKSHELF_KEY), before);
  s.setItem(BOOKSHELF_KEY, "x".repeat(LIBRARY_LIMITS.shelfBytes + 1)); assert.equal(readBookshelf(s).status, "damaged");
});

test("favorite changes, per-record deletions, cleaning and confirmed clear functions touch only their own keys", () => {
  const { instance: s } = storage(); s.setItem("searchHistory", "cloud-history-sentinel"); writeProgress(s, progress()); saveHistory(s, "原始关键词"); setBookshelfItem(s, item(), true);
  const progressBefore = s.getItem(READER_PROGRESS_KEY), historyBefore = s.getItem(MANGA_HISTORY_KEY);
  setBookshelfItem(s, item(), false); setBookshelfItem(s, item(), false); assert.equal(s.getItem(READER_PROGRESS_KEY), progressBefore); assert.equal(s.getItem(MANGA_HISTORY_KEY), historyBefore);
  setBookshelfItem(s, item(), true); const shelfBefore = s.getItem(BOOKSHELF_KEY);
  removeMangaHistory(s, history()); clearMangaLocalRecords(s, "history"); cleanMangaLocalRecords(s, "history");
  assert.equal(s.getItem(BOOKSHELF_KEY), shelfBefore); assert.equal(s.getItem(READER_PROGRESS_KEY), progressBefore);
  saveHistory(s, "原始关键词"); const restoredHistory = s.getItem(MANGA_HISTORY_KEY); clearMangaLocalRecords(s, "bookshelf");
  assert.equal(s.getItem(MANGA_HISTORY_KEY), restoredHistory); assert.equal(s.getItem(READER_PROGRESS_KEY), progressBefore); assert.equal(s.getItem("searchHistory"), "cloud-history-sentinel");
});

test("history accepts only complete valid submitted query contexts and never truncates or repairs an invalid query", () => {
  for (const [keyword, providers] of [["", ["dm5"]], ["  ", ["dm5"]], ["x", []], ["x", ["unknown"]], ["x".repeat(101), ["dm5"]], ["x\n", ["dm5"]], ["海", ["dumanwu"]], ["1234567890123", ["dumanwu", "dm5"]], ["\ud800", ["dm5"]]]) assert.equal(submittedMangaQuery(keyword, providers), undefined);
  assert.deepEqual(submittedMangaQuery("  😊  ", ["dumanwu", "dm5"]), { keyword: "😊", contentLanguage: "zh", providers: ["dm5", "dumanwu"] });
  const { instance: s } = storage(); assert.deepEqual(saveHistory(s, "x".repeat(101)), { ok: false, reason: "invalid" }); assert.equal(s.getItem(MANGA_HISTORY_KEY), null);
  assert.equal(saveHistory(s, "x".repeat(100)).ok, true); assert.equal(readMangaHistory(s).records[0].keyword.length, 100);
});

test("history deduplication uses exact trimmed keyword/category/source set, with newest submission first", () => {
  const { instance: s } = storage(); saveHistory(s, "  同名  ", ["dm5", "tuku"], now); saveHistory(s, "同名", ["tuku", "dm5", "dm5"], now + 1);
  assert.equal(readMangaHistory(s).records.length, 1); assert.deepEqual(readMangaHistory(s).records[0].providers, ["tuku", "dm5"]); assert.equal(readMangaHistory(s).records[0].submittedAt, now + 1);
  saveHistory(s, "同名", ["dm5"], now + 2); saveHistory(s, "Title", ["dm5"], now + 3); saveHistory(s, "title", ["dm5"], now + 4);
  saveHistory(s, "é", ["dm5"], now + 5); saveHistory(s, "e\u0301", ["dm5"], now + 6);
  assert.equal(readMangaHistory(s).records.length, 6); assert.notEqual(mangaHistoryKey(history()), mangaHistoryKey(history({ providers: ["tuku"] })));
});

test("history caps at forty recent entries, applies ninety-day retention and isolates malformed records", () => {
  const { instance: s } = storage(); for (let n = 0; n < 60; n++) saveHistory(s, `query${n}`, ["dm5"], now + n);
  assert.equal(readMangaHistory(s).records.length, 40); assert.equal(readMangaHistory(s).records[0].keyword, "query59"); assert.equal(readMangaHistory(s).records.at(-1)?.keyword, "query20");
  s.setItem(MANGA_HISTORY_KEY, JSON.stringify({ version: 1, records: [history(), null, history({ category: "cloud" as "manga" }), history({ keyword: "expired", submittedAt: now - 91 * 86400_000 }), history({ keyword: "future", submittedAt: now + 120_000 })] }));
  const view = readMangaHistory(s, now); assert.equal(view.records.length, 1); assert.equal(view.discarded, 4);
  s.setItem(MANGA_HISTORY_KEY, "broken"); assert.equal(readMangaHistory(s).records.length, 0);
  s.setItem(MANGA_HISTORY_KEY, JSON.stringify({ version: 8, records: [] })); assert.equal(readMangaHistory(s).status, "old_version"); assert.deepEqual(saveHistory(s, "valid"), { ok: false, reason: "old_version" });
});

test("history reuse restores the manga context and sources at page one without sending a request", () => {
  const original = history({ providers: ["manhuagui", "dm5"], keyword: "原始/关键词" });
  const restored = mangaHistoryContext(original)!; assert.deepEqual(restored, { keyword: "原始/关键词", contentLanguage: "zh", providers: ["dm5", "manhuagui"], pages: {} });
  restored.providers.pop(); assert.deepEqual(original.providers, ["manhuagui", "dm5"]);
  assert.equal(mangaHistoryContext(history({ category: "cloud" as "manga" })), undefined);
});

test("mutations reread authoritative storage instead of overwriting a captured old tab snapshot", () => {
  const { instance: s } = storage(); setBookshelfItem(s, item(), true); const captured = readBookshelf(s);
  setBookshelfItem(s, item({ itemId: "other/源" }), true); removeBookshelfItem(s, captured.records[0].item);
  assert.deepEqual(readBookshelf(s).records.map(r => r.item.itemId), ["other/源"]);
  saveHistory(s, "a"); const oldHistory = readMangaHistory(s).records[0]; saveHistory(s, "b"); removeMangaHistory(s, oldHistory);
  assert.deepEqual(readMangaHistory(s).records.map(r => r.keyword), ["b"]);
});

test("resume validates original source, item, chapter, page count and image identity, and preserves actual page offset", () => {
  const p = progress(), list = images(); assert.deepEqual(checkProgressResume(p, p, list, p.sourceId), { state: "valid", page: 5, offset: .42 });
  assert.deepEqual(checkProgressResume(undefined, p, list, p.sourceId), { state: "missing" });
  for (const identity of [{ ...p, providerId: "tuku" as const }, { ...p, itemId: "other" }, { ...p, chapterId: "other" }]) assert.equal(checkProgressResume(p, identity, list, p.sourceId).state, "identity_changed");
  assert.equal(checkProgressResume(p, p, list, "other/source").state, "identity_changed"); assert.equal(checkProgressResume(p, p, list.slice(1), p.sourceId).state, "content_changed");
  assert.equal(checkProgressResume(p, p, list.map((i, n) => n === 5 ? { ...i, imageId: "replacement" } : i), p.sourceId).state, "content_changed");
  assert.equal(validProgress({ ...p, pageIndex: 99 }), false); assert.equal(validProgress({ ...p, offset: 2 }), false);
});

function verificationAdapter() {
  const p = progress(), calls: Operation[] = [];
  const chapter = { ...p, title: "原章名称", sourceUrl: "https://www.dm5.com/m1/", sourceOrder: 17, sectionId: "volume", kind: "volume" as const, access: "public" as const };
  const catalog: ChapterCatalog = { ...item(), sections: [{ sectionId: "volume", title: "原分组", kind: "volume", chapters: [chapter] }], completeness: "complete", pagination: { current: { kind: "page", page: 1 }, hasMore: false, next: null } };
  const pages: ChapterImages = { ...p, images: images(), expectedPages: 12, missingPageIndices: [], completeness: "complete", resolvedAt: new Date().toISOString() };
  const adapter: MangaAdapter = { providerId: "dm5", search: async () => { throw Error("unexpected search"); }, detail: async () => item(), catalog: async () => catalog, chapterImages: async () => pages };
  const signal = new AbortController().signal;
  const run = async <T>(operation: Operation, work: (signal: AbortSignal) => Promise<T>) => { calls.push(operation); return work(signal); };
  return { adapter, catalog, pages, signal, calls, run };
}
test("shelf verification uses the existing adapter, keeps sourceOrder, and requests no chapter when no progress exists", async () => {
  const f = verificationAdapter(); assert.deepEqual(await verifyBookshelfItem(item(), undefined, f.adapter, f.signal, f.run), { state: "ready" }); assert.deepEqual(f.calls, ["detail"]);
  const result = await verifyBookshelfItem(item(), progress().chapterId, f.adapter, f.signal, f.run);
  assert.equal(result.state, "ready"); if (result.state === "ready") { assert.equal(result.chapter?.sourceOrder, 17); assert.deepEqual(result.images, images()); }
  assert.deepEqual(f.calls, ["detail", "detail", "catalog", "chapterImages"]);
});
test("changed source metadata, wrong source/item, missing chapters and malformed image sets cannot qualify continue reading", async () => {
  const f = verificationAdapter(); assert.equal(sameOriginalItem(item(), item({ providerId: "tuku" })), false); assert.equal(sameOriginalItem(item(), item({ sourceId: "changed" })), false);
  assert.equal((await verifyBookshelfItem(item({ sourceId: "changed" }), progress().chapterId, f.adapter, f.signal, f.run)).state, "identity_changed");
  assert.equal((await verifyBookshelfItem(item(), "missing", f.adapter, f.signal, f.run)).state, "chapter_missing"); assert.ok(!f.calls.includes("chapterImages"));
  f.adapter.catalog = async () => ({ ...f.catalog, itemId: "other" }); assert.equal((await verifyBookshelfItem(item(), progress().chapterId, f.adapter, f.signal, f.run)).state, "identity_changed");
  f.adapter.catalog = async () => f.catalog; f.adapter.chapterImages = async () => ({ ...f.pages, expectedPages: 99 }); await assert.rejects(verifyBookshelfItem(item(), progress().chapterId, f.adapter, f.signal, f.run));
});
test("verification cancellation never starts queued work or publishes late results", async () => {
  const f = verificationAdapter(), controller = new AbortController(); controller.abort();
  await assert.rejects(verifyBookshelfItem(item(), progress().chapterId, f.adapter, controller.signal, f.run)); assert.deepEqual(f.calls, []);
  const running = new AbortController(); f.adapter.detail = async () => { running.abort(); return item(); };
  await assert.rejects(verifyBookshelfItem(item(), progress().chapterId, f.adapter, running.signal, f.run)); assert.deepEqual(f.calls, ["detail"]);
});

test("shared request slots cap shelf verification and release aborted queue listeners and active grants", async () => {
  const slots = new MangaRequestSemaphore(2), a = new AbortController(), b = new AbortController(), queued = new AbortController();
  const releaseA = await slots.acquire(a.signal), releaseB = await slots.acquire(b.signal), waiting = slots.acquire(queued.signal);
  assert.deepEqual(slots.stats(), { active: 2, queued: 1 }); queued.abort(new Error("cancelled")); await assert.rejects(waiting);
  assert.deepEqual(slots.stats(), { active: 2, queued: 0 }); releaseA(); releaseA(); releaseB(); assert.deepEqual(slots.stats(), { active: 0, queued: 0 });
});

test("local subscriptions handle same-tab and other-tab changes, origin clear, and fully release listeners", () => {
  const surface = new EventTarget(); let calls = 0;
  const stop = subscribeMangaLocalChanges(surface, [BOOKSHELF_KEY, READER_PROGRESS_KEY], () => calls++);
  const storageEvent = (key: string | null) => Object.assign(new Event("storage"), { key });
  surface.dispatchEvent(storageEvent(MANGA_HISTORY_KEY)); assert.equal(calls, 0);
  surface.dispatchEvent(storageEvent(BOOKSHELF_KEY)); surface.dispatchEvent(storageEvent(null));
  surface.dispatchEvent(new CustomEvent(MANGA_LOCAL_EVENT, { detail: { key: READER_PROGRESS_KEY } })); assert.equal(calls, 3);
  stop(); surface.dispatchEvent(storageEvent(BOOKSHELF_KEY)); surface.dispatchEvent(new CustomEvent(MANGA_LOCAL_EVENT, { detail: { key: READER_PROGRESS_KEY } })); assert.equal(calls, 3);
});

test("disposed progress writers flush once, ignore stale updates and never recreate timers", async () => {
  const { instance: s } = storage(); let writes = 0;
  const counting = { ...s, setItem: (key: string, raw: string) => { writes++; s.setItem(key, raw); } };
  const writer = new ProgressWriter(counting, () => {}, 10); writer.schedule(progress()); writer.dispose(); writer.dispose();
  writer.schedule(progress({ offset: .99 })); await pause(25); assert.equal(writes, 1); assert.equal(readProgress(s, item(), item().sourceId)?.offset, .42);
  writeProgress(s, progress({ updatedAt: now + 10, offset: .7 })); writeProgress(s, progress({ updatedAt: now, offset: .1 })); assert.equal(readProgress(s, item(), item().sourceId)?.offset, .7);
  let ran = false; await withMangaLocalLock(() => { ran = true; }); assert.equal(ran, true);
});

test("final progress flush commits synchronously even with a queued Web Lock and prevents late stale writes", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(navigator, "locks"), jobs: (() => void)[] = [];
  Object.defineProperty(navigator, "locks", { configurable: true, value: { request: (_name: string, work: () => unknown) => new Promise(resolve => jobs.push(() => resolve(work()))) } });
  try {
    const { instance: s } = storage(); let writes = 0, reports = 0;
    const counting = { ...s, setItem: (key: string, raw: string) => { writes++; s.setItem(key, raw); } };
    const pending = new ProgressWriter(counting, () => reports++, 1000);
    pending.schedule(progress()); pending.flushNow(); assert.equal(writes, 1); assert.equal(jobs.length, 0); pending.dispose();
    const queued = new ProgressWriter(counting, () => reports++, 1000);
    queued.schedule(progress({ updatedAt: now + 1 })); queued.flush(); assert.equal(jobs.length, 1); assert.equal(writes, 1);
    queued.schedule(progress({ updatedAt: now + 2, pageIndex: 8, imageId: "原图/8", offset: .73 })); queued.dispose();
    assert.equal(writes, 2); assert.equal(readProgress(s, item(), item().sourceId)?.pageIndex, 8);
    for (const job of jobs) job(); await pause();
    assert.equal(writes, 2); assert.equal(reports, 1); assert.equal(readProgress(s, item(), item().sourceId)?.offset, .73);
  } finally {
    if (descriptor) Object.defineProperty(navigator, "locks", descriptor); else Reflect.deleteProperty(navigator, "locks");
  }
});

test("bookshelf routes preserve admin priority, nested paths and opaque reader identities", () => {
  for (const admin of ["/manga", "/manga/bookshelf", "/manga/secret"]) assert.equal(mangaBasePath(admin), "/comics");
  assert.equal(mangaBasePath("/comics/bookshelf"), "/manga"); assert.equal(mangaBookshelfHref("/comics", "zh-TW"), "/comics/bookshelf?lang=zh-TW");
  assert.deepEqual(parseMangaRoute(["bookshelf"]), { kind: "bookshelf" }); assert.equal(parseMangaRoute(["bookshelf", "extra"]), null);
  const p = progress(), url = new URL(mangaReaderHref("/comics", p, "from=bookshelf&resume=1"), "https://local.test");
  assert.deepEqual(parseMangaRoute(url.pathname.split("/").slice(2))?.kind, "reader"); assert.equal(url.searchParams.get("sid"), p.sourceId);
  assert.equal(parseMangaRoute([p.providerId, encodeItemId(p.itemId), "read", encodeItemId(p.chapterId)])?.kind, "reader");
});


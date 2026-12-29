import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import { chapterKey, type ChapterCatalog, type ChapterImages, type MangaAdapter, type MangaChapter, type MangaImage, type MangaItem } from "../../src/lib/manga/types";
import { MangaRequestError } from "../../src/lib/manga/errors";
import { readBoundedBytes, ResponseReadError } from "../../src/lib/manga/node-protocol";
import { createMangaNodeTransport } from "../../src/lib/manga/node-transport";
import { MANGA_NODE_PROTOCOL } from "../../src/lib/manga/node-protocol";
import { validateImageBytes } from "../../src/lib/manga/media";
import { DOWNLOAD_BOUNDS, DEFAULT_DOWNLOAD_OPTIONS, MiB } from "../../src/lib/manga/download/limits";
import { MangaDownloadQueue } from "../../src/lib/manga/download/queue";
import { chapterDownloadAvailable, chapterRange, selectedChapters, validateDownloadPlan } from "../../src/lib/manga/download/selection";
import { downloadPages } from "../../src/lib/manga/download/pages";
import { assertZipPath, downloadNames, safeFileComponent } from "../../src/lib/manga/download/names";
import { BlobZipSink, directoryZipSink, type DownloadDirectory } from "../../src/lib/manga/download/save";
import { MangaZipWriter } from "../../src/lib/manga/download/zip-core";
import { WorkerZipPacker, type ZipWorkerLike } from "../../src/lib/manga/download/worker-client";
import { ZIP_WORKER_PROTOCOL, type ZipWorkerRequest, type ZipWorkerResponse } from "../../src/lib/manga/download/worker-protocol";
import { DownloadError, type DownloadPlan, type ZipPacker, type ZipSink } from "../../src/lib/manga/download/types";

const digest = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");
const item: MangaItem = { providerId: "dm5", itemId: "/原始/作品_😀/", sourceId: "斜/杠_é", title: "../CON:同名\\漫画🌊?", sourceUrl: "https://www.dm5.com/manhua-test/" };
const chapters: MangaChapter[] = [0, 1, 2].map(i => ({ providerId: item.providerId, itemId: item.itemId, chapterId: `/原始/章/${i}_é/`, title: `../同名:章\\?${i % 2}`, sourceUrl: `https://www.dm5.com/m${i + 1}/`, sourceOrder: [4, 8, 1][i], sectionId: i === 2 ? "extra" : "main", kind: i === 2 ? "extra" : "main", access: "public" }));
const catalog: ChapterCatalog = { ...item, completeness: "complete", pagination: { current: { kind: "page", page: 1 }, next: null, hasMore: false }, sections: [{ sectionId: "main", title: "正篇", kind: "main", chapters: chapters.slice(0, 2) }, { sectionId: "extra", title: "番外", kind: "extra", chapters: [chapters[2]] }] };
const plan = (changes: Partial<DownloadPlan> = {}): DownloadPlan => ({ item, catalog, chapters, options: { ...DEFAULT_DOWNLOAD_OPTIONS }, ...changes });
const png = (size = 24) => { const bytes = new Uint8Array(size); bytes.set([137, 80, 78, 71, 13, 10, 26, 10]); return bytes; };
const jpeg = new Uint8Array([255, 216, 255, 224, 0, 10, 74, 70, 73, 70, 0, 0, 0, 0, 255, 217]);
const webp = new Uint8Array([82, 73, 70, 70, 16, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 32]);
const signal = () => new AbortController().signal;
function pages(chapter: MangaChapter, count = 3): ChapterImages {
  return { ...chapter, expectedPages: count, completeness: "complete", missingPageIndices: [], resolvedAt: new Date().toISOString(), images: Array.from({ length: count }, (_, pageIndex) => ({ ...chapter, imageId: `${chapter.chapterId}#原始/${pageIndex + 1}_😀`, pageIndex, url: `https://source-cdn.example.test/${pageIndex}.png`, address: { kind: "unknown" } })) };
}
const expectCode = (code: string) => (error: unknown) => error instanceof DownloadError && error.code === code;
async function until(queue: MangaDownloadQueue, predicate: () => boolean): Promise<void> {
  if (predicate()) return;
  await new Promise<void>((resolve, reject) => {
    const clean = () => { clearTimeout(timer); clearInterval(poll); off(); };
    const check = () => { if (predicate()) { clean(); resolve(); } };
    const timer = setTimeout(() => { clean(); reject(new Error("Download test condition timed out: " + JSON.stringify(queue.snapshot()))); }, 5000);
    const off = queue.subscribe(check), poll = setInterval(check, 5);
    check();
  });
}
const current = (queue: MangaDownloadQueue, id: string) => queue.snapshot().find(t => t.id === id)!;
function localPacker(sink: ZipSink, limits: { volumeBytes: number; entries: number }): ZipPacker {
  let tail = Promise.resolve();
  const writer = new MangaZipWriter(limits, bytes => { const owned = new Uint8Array(bytes); tail = tail.then(() => sink.write(owned)); });
  return { async add(path, bytes, inner) { inner.throwIfAborted(); const sha256 = digest(bytes); writer.add(path, bytes); await tail; return { sha256 }; }, async finish(manifest, inner) { inner.throwIfAborted(); writer.add("manifest.json", new TextEncoder().encode(manifest)); writer.finish(); await tail; writer.dispose(); }, dispose() { writer.dispose(); } };
}
function harness(config: { bytes?: (image: MangaImage, inner: AbortSignal) => Promise<Uint8Array>; parse?: (chapter: MangaChapter, attempt: number) => ChapterImages; packer?: (sink: ZipSink, inner: AbortSignal, limits: { volumeBytes: number; entries: number }) => ZipPacker; save?: (blob: Blob) => Promise<void> } = {}) {
  const calls: { image: MangaImage; at: number; signal: AbortSignal }[] = [], parseCalls = new Map<string, number>(), saved: Uint8Array[] = [];
  let active = 0, maxActive = 0, abortedSinks = 0;
  const adapter: MangaAdapter = { providerId: "dm5", search: async () => { throw Error("unused"); }, detail: async () => ({ ...item }), catalog: async () => catalog,
    chapterImages: async chapter => { const actual = chapters.find(c => chapterKey(c) === chapterKey(chapter))!; const key = chapterKey(actual), attempt = (parseCalls.get(key) ?? 0) + 1; parseCalls.set(key, attempt); return config.parse?.(actual, attempt) ?? pages(actual); },
    imageBytes: async (image, { signal: inner }) => { calls.push({ image, at: Date.now(), signal: inner }); active++; maxActive = Math.max(maxActive, active); try { const bytes = await (config.bytes ? config.bytes(image, inner) : Promise.resolve(png())); return { bytes, contentType: "image/png", format: "png" }; } finally { active--; } },
  };
  const queue = new MangaDownloadQueue({ adapter: () => adapter, operation: (_id, _op, inner, work) => work(inner), origin: "http://127.0.0.1:47828",
    packer: config.packer ?? ((sink, _inner, limits) => localPacker(sink, limits)),
    sink: async (_name, limit) => { const sink = new BlobZipSink(limit); return { write: b => sink.write(b), close: () => sink.close(), abort: async () => { abortedSinks++; await sink.abort(); } }; },
    saveBlob: async blob => { if (config.save) await config.save(blob); saved.push(new Uint8Array(await blob.arrayBuffer())); },
  });
  return { queue, calls, parseCalls, saved, maxActive: () => maxActive, abortedSinks: () => abortedSinks };
}
async function saveGenerated(queue: MangaDownloadQueue, id: string) {
  await until(queue, () => !!current(queue, id).volumes.find(v => v.saveState === "generated"));
  const volume = current(queue, id).volumes.find(v => v.saveState === "generated")!;
  await queue.save(id, volume.id);
}

test("a Cloudflare challenge terminates a bulk download before the next batch or chapter", async () => {
  const { queue, calls, parseCalls, saved } = harness({
    bytes: async () => { throw new MangaRequestError("dm5", "imageBytes", "CLOUDFLARE_CHALLENGE", { httpStatus: 403 }); },
  });
  const id = queue.add(plan());
  await until(queue, () => !queue.stats().activeTasks);
  const task = current(queue, id);
  assert.equal(task.state, "failed");
  assert.equal(task.error?.error?.code, "CLOUDFLARE_CHALLENGE");
  assert.equal(task.canRetry, false);
  assert.ok(calls.length > 0 && calls.length <= DEFAULT_DOWNLOAD_OPTIONS.imageConcurrency);
  assert.equal(parseCalls.size, 1);
  assert.equal(queue.stats().requests, 0);
  assert.equal(queue.stats().workers, 0);
  assert.equal(saved.length, 0);
  queue.dispose();
});
test("download selection preserves groups, original source order and Unicode/slash identities", () => {
  const raw = JSON.stringify(catalog), sorted = validateDownloadPlan(plan()).chapters;
  assert.deepEqual(sorted.map(c => c.sourceOrder), [1, 4, 8]);
  assert.deepEqual(chapterRange(catalog, chapters[0], chapters[2]).map(c => c.chapterId), [chapters[2].chapterId, chapters[0].chapterId]);
  assert.deepEqual(selectedChapters(catalog, new Set(chapters.map(chapterKey))), sorted);
  assert.equal(JSON.stringify(catalog), raw);
  assert.equal(chapterDownloadAvailable({ ...chapters[0], access: "paid" }), false);
});
test("selection rejects incomplete catalogs, no selection, foreign and duplicate chapter identities", () => {
  assert.throws(() => validateDownloadPlan(plan({ chapters: [] })), expectCode("NO_SELECTION"));
  assert.throws(() => validateDownloadPlan(plan({ catalog: { ...catalog, completeness: "partial" } })), expectCode("CATALOG_INCOMPLETE"));
  assert.throws(() => validateDownloadPlan(plan({ chapters: [chapters[0], chapters[0]] })), expectCode("IDENTITY_MISMATCH"));
  assert.throws(() => validateDownloadPlan(plan({ chapters: [{ ...chapters[0], providerId: "tuku" }] })), expectCode("IDENTITY_MISMATCH"));
  assert.throws(() => validateDownloadPlan(plan({ options: { ...DEFAULT_DOWNLOAD_OPTIONS, retries: 3 } })), expectCode("INVALID_OPTIONS"));
});
test("safe filenames are Unicode aware and source identity separates same-name works", async () => {
  for (const name of ["../..", "CON", "nul.txt", "a/b\\c:*?<>|", "\u202efile.jpg", "😀".repeat(200)]) {
    const safe = safeFileComponent(name); assert.ok(!/[\\/:*?<>|\u202e]/.test(safe)); assert.ok(new TextEncoder().encode(safe).length <= 61);
    assertZipPath(safe + "/000001.png");
  }
  for (const path of ["../outside.png", "/absolute.png", "a/../b.png", "a\\b.png", "a//b.png", "a/C:drive.png", "a/\u0000.png"]) assert.throws(() => assertZipPath(path));
  const a = await downloadNames(item, chapters, "task"), b = await downloadNames({ ...item, providerId: "tuku" }, chapters.map(c => ({ ...c, providerId: "tuku" })), "task");
  assert.notEqual([...a.folders.values()][0], [...b.folders.values()][0]);
  assert.equal(new Set(a.folders.values()).size, 3);
  assert.ok([...a.folders.values()].every(path => !path.includes("../") && path.includes("同名")));
});
test("missing pages retain original indices while conflicting identities are excluded", () => {
  const chapter = chapters[0], data = pages(chapter);
  const missing = downloadPages({ ...data, completeness: "partial", images: [data.images[0], data.images[2]], missingPageIndices: [1] }, chapter);
  assert.deepEqual(missing.images.map(i => i.pageIndex), [0, 2]); assert.equal(missing.failures.length, 1); assert.equal(missing.failures[0].code, "MISSING_PAGE");
  const duplicate = downloadPages({ ...data, images: [data.images[0], { ...data.images[1], imageId: data.images[0].imageId }, data.images[2]] }, chapter);
  assert.deepEqual(duplicate.images.map(i => i.pageIndex), [2]); assert.ok(duplicate.failures.every(f => f.code === "DUPLICATE_IMAGE"));
});
test("scrambled pages, empty and unknown counts cannot become complete archives", () => {
  const data = pages(chapters[0]);
  assert.equal(downloadPages({ ...data, images: [data.images[1], data.images[0], data.images[2]] }, chapters[0]).failures[0].code, "PAGE_ORDER");
  assert.equal(downloadPages({ ...data, images: [], expectedPages: 0 }, chapters[0]).failures[0].code, "EMPTY_CHAPTER");
  assert.equal(downloadPages({ ...data, expectedPages: undefined }, chapters[0]).failures[0].code, "UNKNOWN_PAGE_COUNT");
  assert.throws(() => downloadPages({ ...data, images: [{ ...data.images[0], providerId: "tuku" }] }, chapters[0]), expectCode("IDENTITY_MISMATCH"));
});
test("bounded response validates declared/actual lengths and cancels oversized bodies before reading", async () => {
  for (const length of ["0", "100", "-1", "abc"]) await assert.rejects(readBoundedBytes(new Response(png(), { headers: { "Content-Length": length } }), 100, signal()), e => e instanceof ResponseReadError && e.kind === "length");
  assert.equal((await readBoundedBytes(new Response(png(), { headers: { "Content-Length": "24" } }), 100, signal())).length, 24);
  let reads = 0, cancels = 0;
  const stream = new ReadableStream({ pull(controller) { reads++; controller.enqueue(png()); }, cancel() { cancels++; } });
  await assert.rejects(readBoundedBytes(new Response(stream, { headers: { "Content-Length": "101" } }), 100, signal()), e => e instanceof ResponseReadError && e.kind === "limit");
  assert.ok(reads <= 1); assert.equal(cancels, 1);
  await assert.rejects(readBoundedBytes(new Response(png(101)), 100, signal()), e => e instanceof ResponseReadError && e.kind === "limit");
});
test("image protocol rejects successful HTML/JSON, MIME mismatches and non-success image statuses", async () => {
  const image = pages(chapters[0]).images[0];
  for (const type of ["text/html", "application/json", "image/jpeg"]) assert.throws(() => validateImageBytes(image, { bytes: png(), contentType: type }, true), e => e instanceof MangaRequestError && e.diagnostic.code === "INVALID_IMAGE");
  assert.throws(() => validateImageBytes(image, { bytes: new TextEncoder().encode('{"error":"failed"}'), contentType: "image/png" }, true));
  for (const [bytes, format] of [[png(), "png"], [jpeg, "jpeg"], [webp, "webp"]] as const) assert.equal(validateImageBytes(image, { bytes, contentType: format === "jpeg" ? "image/jpeg" : `image/${format}`, format }, true), format);
  const payload = { protocol: MANGA_NODE_PROTOCOL, providerId: "dm5", itemId: "/manhua-test/", chapterId: "/m1/", pageIndex: 0, expectedPages: 1 } as const;
  const transport = createMangaNodeTransport(async () => new Response(jpeg, { status: 404, headers: { "Content-Type": "image/jpeg" } }));
  await assert.rejects(transport.imageBytes(payload, signal()), e => e instanceof MangaRequestError && e.diagnostic.code === "HTTP_ERROR");
});
test("ZIP32 STORE structure preserves byte digests, Unicode names and central-directory order", async () => {
  const chunks: Uint8Array[] = [], paths = ["漫画🌊/000004_章/000001.jpg", "漫画🌊/000004_章/000002.png", "漫画🌊/000008_章/000001.webp"];
  const writer = new MangaZipWriter({ volumeBytes: MiB, entries: 4 }, bytes => chunks.push(new Uint8Array(bytes)));
  const originals = [jpeg, png(), webp];
  [2, 0, 1].forEach(i => writer.add(paths[i], originals[i])); writer.add("manifest.json", new TextEncoder().encode('{"result":"complete"}')); writer.finish();
  const zipped = new Uint8Array(Buffer.concat(chunks)), files = unzipSync(zipped);
  assert.deepEqual(Object.keys(files), [...paths, "manifest.json"]);
  [jpeg, png(), webp].forEach((bytes, i) => assert.equal(digest(files[paths[i]]), digest(bytes)));
  const view = new DataView(zipped.buffer), end = zipped.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50); assert.equal(view.getUint16(end + 10, true), 4);
  let central = view.getUint32(end + 16, true);
  for (let i = 0; i < 4; i++) { assert.equal(view.getUint32(central, true), 0x02014b50); assert.equal(view.getUint16(central + 10, true), 0); if (i < 3) assert.ok(view.getUint16(central + 8, true) & 0x800); central += 46 + view.getUint16(central + 28, true) + view.getUint16(central + 30, true) + view.getUint16(central + 32, true); }
});
test("ZIP writer rejects overwrite, ZIP64-scale settings, unsafe paths and entry/byte limits", () => {
  assert.throws(() => new MangaZipWriter({ volumeBytes: 0xffffffff, entries: 1 }, () => {}), expectCode("ZIP_LIMIT"));
  assert.throws(() => new MangaZipWriter({ volumeBytes: MiB, entries: 65536 }, () => {}), expectCode("ZIP_LIMIT"));
  const writer = new MangaZipWriter({ volumeBytes: 1024, entries: 1 }, () => {});
  assert.throws(() => writer.add("../outside", png()), expectCode("ZIP_LIMIT")); writer.add("ok.png", png());
  assert.throws(() => writer.add("ok.png", png()), expectCode("ZIP_LIMIT")); assert.throws(() => writer.add("other.png", png()), expectCode("ZIP_LIMIT")); writer.dispose();
});
test("queue downloads multiple chapters once, writes a full identity/format/digest manifest and separates save initiation", async () => {
  const h = harness(), id = h.queue.add(plan());
  assert.equal(h.queue.add(plan()), id);
  await until(h.queue, () => current(h.queue, id).activity === "waiting_save");
  assert.equal(current(h.queue, id).state, "complete"); assert.equal(current(h.queue, id).volumes[0].saveState, "generated"); assert.equal(h.saved.length, 0);
  await saveGenerated(h.queue, id); await until(h.queue, () => h.queue.stats().activeTasks === 0);
  assert.equal(h.calls.length, 9); assert.equal(current(h.queue, id).volumes[0].saveState, "initiated");
  const files = unzipSync(h.saved[0]), manifest = JSON.parse(new TextDecoder().decode(files["manifest.json"]));
  assert.equal(Object.keys(files).length, 10); assert.equal(manifest.item.itemId, item.itemId); assert.equal(manifest.item.sourceId, item.sourceId);
  assert.deepEqual(manifest.chapters.map((r: { chapter: MangaChapter }) => r.chapter.sourceOrder), [1, 4, 8]);
  assert.ok(manifest.pages.every((p: { sha256: string; path: string }) => p.sha256 === digest(files[p.path]))); assert.equal(manifest.failures.length, 0);
  assert.equal(h.queue.add(plan()), id); assert.deepEqual(h.queue.stats().imageSlots, { active: 0, queued: 0 }); h.queue.dispose();
});
test("same-title cross-source ZIP tasks keep slash/Unicode identities, bytes and removal boundaries separate", async () => {
  const originals = ["dm5", "tuku"] as const, saved: { name: string; bytes: Uint8Array }[] = [];
  const sourceItems = originals.map(providerId => ({ ...item, providerId, sourceUrl: providerId === "tuku" ? "https://www.tuku.cc/manga-test/" : item.sourceUrl }));
  const sourceChapters = sourceItems.map(i => ({ ...chapters[0], providerId: i.providerId, itemId: i.itemId, sourceUrl: i.providerId === "tuku" ? "https://www.tuku.cc/chapter1/" : chapters[0].sourceUrl }));
  const sourceCatalogs = sourceItems.map((i, n) => ({ ...catalog, ...i, sections: [{ ...catalog.sections[0], chapters: [sourceChapters[n]] }] }));
  const adapters = originals.map((providerId, n): MangaAdapter => ({ providerId, search: async () => { throw Error("unused"); }, detail: async () => sourceItems[n], catalog: async () => sourceCatalogs[n], chapterImages: async () => pages(sourceChapters[n]), imageBytes: async image => { assert.equal(image.providerId, providerId); return { bytes: n ? jpeg.slice() : png(), contentType: n ? "image/jpeg" : "image/png", format: n ? "jpeg" : "png" }; } }));
  const queue = new MangaDownloadQueue({ adapter: id => adapters.find(a => a.providerId === id), operation: (_id, _op, inner, work) => work(inner), origin: "http://127.0.0.1:47828", packer: (sink, _signal, limits) => localPacker(sink, limits), sink: async (_name, limit) => new BlobZipSink(limit), saveBlob: async (blob, name) => { saved.push({ name, bytes: new Uint8Array(await blob.arrayBuffer()) }); } });
  const ids = originals.map((_providerId, n) => queue.add({ item: sourceItems[n], catalog: sourceCatalogs[n], chapters: [sourceChapters[n]], options: { ...DEFAULT_DOWNLOAD_OPTIONS, runningTasks: 2 } }));
  assert.notEqual(ids[0], ids[1]); await saveGenerated(queue, ids[0]);
  await until(queue, () => current(queue, ids[0]).activity === undefined); queue.remove(ids[0]);
  assert.equal(queue.snapshot().length, 1); assert.equal(current(queue, ids[1]).item.providerId, "tuku");
  await saveGenerated(queue, ids[1]); await until(queue, () => queue.stats().activeTasks === 0);
  const paths: string[][] = [];
  for (let n = 0; n < 2; n++) {
    const archive = saved.find(s => s.name.includes("__" + originals[n] + "__"))!, files = unzipSync(archive.bytes), manifest = JSON.parse(new TextDecoder().decode(files["manifest.json"]));
    assert.equal(manifest.item.providerId, originals[n]); assert.equal(manifest.item.itemId, item.itemId); assert.equal(manifest.item.sourceId, item.sourceId);
    assert.equal(manifest.pages.length, 3); paths.push(manifest.pages.map((p: { path: string }) => p.path));
    assert.ok(manifest.pages.every((p: { providerId: string; imageId: string; chapterId: string; path: string; sha256: string }) => p.providerId === originals[n] && p.chapterId === chapters[0].chapterId && p.imageId.includes("原始/") && digest(files[p.path]) === digest(n ? jpeg : png()) && p.sha256 === digest(files[p.path])));
  }
  assert.ok(paths[0].every(p => !paths[1].includes(p))); queue.dispose();
});
test("failed-item retries honor rate limits and never fetch successful pages again", async () => {
  let failed = false;
  const h = harness({ bytes: async image => { if (image.pageIndex === 1 && !failed) { failed = true; throw new MangaRequestError("dm5", "imageBytes", "RATE_LIMITED", { retryAfterMs: 100 }); } return png(); } });
  const id = h.queue.add(plan({ chapters: [chapters[0]] })); await until(h.queue, () => current(h.queue, id).activity === "retry_review");
  assert.equal(current(h.queue, id).successfulPages, 2); const failedAt = h.calls.find(c => c.image.pageIndex === 1)!.at; h.queue.retry(id);
  await saveGenerated(h.queue, id); await until(h.queue, () => h.queue.stats().activeTasks === 0);
  assert.equal(current(h.queue, id).state, "complete"); assert.equal(h.calls.filter(c => c.image.pageIndex === 1).length, 2); assert.equal(h.calls.filter(c => c.image.pageIndex === 0).length, 1);
  const files = unzipSync(h.saved[0]), manifest = JSON.parse(new TextDecoder().decode(files["manifest.json"]));
  assert.deepEqual(manifest.pages.map((p: { pageIndex: number }) => p.pageIndex), [0, 1, 2]);
  assert.deepEqual(Object.keys(files), [...manifest.pages.map((p: { path: string }) => p.path), "manifest.json"]);
  assert.ok(h.calls.filter(c => c.image.pageIndex === 1).at(-1)!.at - failedAt >= 100); assert.equal(h.queue.stats().timers, 0); h.queue.dispose();
});
test("HTTP 403 stays a refusal, retry exhaustion yields incomplete ZIP with successful entries intact", async () => {
  const h = harness({ bytes: async image => { if (image.pageIndex === 1) throw new MangaRequestError("dm5", "imageBytes", "HTTP_ERROR", { httpStatus: 403 }); return png(); } });
  const id = h.queue.add(plan({ chapters: [chapters[0]], options: { ...DEFAULT_DOWNLOAD_OPTIONS, retries: 1 } }));
  await until(h.queue, () => current(h.queue, id).activity === "retry_review"); h.queue.retry(id); await saveGenerated(h.queue, id); await until(h.queue, () => h.queue.stats().activeTasks === 0);
  assert.equal(current(h.queue, id).state, "incomplete"); assert.equal(h.parseCalls.get(chapterKey(chapters[0])), 2); assert.equal(h.calls.length, 4);
  const files = unzipSync(h.saved[0]), manifest = JSON.parse(new TextDecoder().decode(files["manifest.json"]));
  assert.equal(manifest.pages.length, 2); assert.equal(manifest.failures[0].error.httpStatus, 403); assert.equal(manifest.failures[0].attempts, 2); assert.equal(current(h.queue, id).canRetry, false); h.queue.dispose();
});
test("explicitly expired addresses reparse once, retain identity and work for later batches", async () => {
  const h = harness({ parse: (chapter, attempt) => { const data = pages(chapter, 5); return { ...data, images: data.images.map(i => ({ ...i, address: { kind: "temporary", expiresAt: new Date(Date.now() + (attempt === 1 ? -1000 : 60_000)).toISOString() } })) }; } });
  const id = h.queue.add(plan({ chapters: [chapters[0]] })); await saveGenerated(h.queue, id); await until(h.queue, () => h.queue.stats().activeTasks === 0);
  assert.equal(current(h.queue, id).state, "complete"); assert.equal(h.parseCalls.get(chapterKey(chapters[0])), 2); assert.equal(h.calls.length, 5); h.queue.dispose();
});
test("same-source reparse that changes an original image ID aborts instead of mixing chapters", async () => {
  const h = harness({ parse: (chapter, attempt) => { const data = pages(chapter); return { ...data, images: data.images.map((i, n) => ({ ...i, imageId: attempt > 1 && n === 0 ? "changed" : i.imageId, address: { kind: "temporary", expiresAt: new Date(Date.now() + (attempt === 1 ? -100 : 60_000)).toISOString() } })) }; } });
  const id = h.queue.add(plan({ chapters: [chapters[0]] })); await until(h.queue, () => h.queue.stats().activeTasks === 0);
  assert.equal(current(h.queue, id).state, "failed"); assert.equal(current(h.queue, id).error?.code, "IDENTITY_MISMATCH"); assert.equal(h.saved.length, 0); h.queue.dispose();
});
test("missing/duplicate pages are manifested and cannot be labelled complete", async () => {
  const h = harness({ parse: chapter => { const data = pages(chapter); return { ...data, completeness: "partial", images: [data.images[0], data.images[2]], missingPageIndices: [1] }; } });
  const id = h.queue.add(plan({ chapters: [chapters[0]] })); await saveGenerated(h.queue, id); await until(h.queue, () => h.queue.stats().activeTasks === 0);
  assert.equal(current(h.queue, id).state, "incomplete"); const files = unzipSync(h.saved[0]); assert.equal(Object.keys(files).length, 3); assert.ok(Object.keys(files).some(p => p.endsWith("000003.png"))); h.queue.dispose();
});
test("single-image over-limit aborts all related requests and does not create a damaged volume", async () => {
  const h = harness({ bytes: async () => png(DOWNLOAD_BOUNDS.imageBytes + 1) }); const id = h.queue.add(plan({ chapters: [chapters[0]] })); await until(h.queue, () => h.queue.stats().activeTasks === 0);
  assert.equal(current(h.queue, id).state, "failed"); assert.equal(current(h.queue, id).error?.code, "IMAGE_LIMIT"); assert.ok(h.calls.length <= 2); assert.equal(h.queue.stats().workers, 0); assert.equal(h.saved.length, 0); h.queue.dispose();
});
test("bounded volumes pause for save, preserve page order across volumes and release each blob", async () => {
  const h = harness({ bytes: async () => png(8 * MiB) }); const id = h.queue.add(plan({ chapters: [chapters[0]], options: { ...DEFAULT_DOWNLOAD_OPTIONS, volumeBytes: 16 * MiB } }));
  for (let i = 0; i < 3; i++) { await until(h.queue, () => current(h.queue, id).volumes.length > i); assert.ok(h.queue.stats().bufferedBytes <= 16 * MiB); assert.ok(h.queue.stats().prefetchedBytes <= 16 * MiB); await h.queue.save(id, current(h.queue, id).volumes[i].id); }
  await until(h.queue, () => h.queue.stats().activeTasks === 0); assert.equal(h.saved.length, 3); assert.equal(h.calls.length, 3); assert.equal(current(h.queue, id).state, "complete");
  const indices = h.saved.flatMap(zip => JSON.parse(new TextDecoder().decode(unzipSync(zip)["manifest.json"])).pages.map((p: { pageIndex: number }) => p.pageIndex));
  assert.deepEqual(indices, [0, 1, 2]); assert.equal(h.queue.stats().bufferedBytes, 0); assert.equal(h.queue.stats().blobs, 0); h.queue.dispose();
});
test("task byte limit stops new work and preserves only earlier valid saved volumes", async () => {
  const h = harness({ bytes: async () => png(8 * MiB) }); const id = h.queue.add(plan({ chapters: [chapters[0]], options: { ...DEFAULT_DOWNLOAD_OPTIONS, volumeBytes: 16 * MiB, taskBytes: 16 * MiB } }));
  await saveGenerated(h.queue, id); await until(h.queue, () => h.queue.stats().activeTasks === 0);
  assert.equal(current(h.queue, id).state, "failed"); assert.equal(current(h.queue, id).error?.code, "TASK_LIMIT"); assert.equal(h.saved.length, 1); assert.equal(h.queue.stats().bufferedBytes, 0); h.queue.dispose();
});
test("cancel aborts a bounded batch and a queued task never starts image work", async () => {
  const h = harness({ bytes: (_image, inner) => new Promise((_resolve, reject) => inner.addEventListener("abort", () => reject(inner.reason), { once: true })) });
  const first = h.queue.add(plan({ chapters: [chapters[0]] })), waiting = h.queue.add(plan({ chapters: [chapters[1]] }));
  await until(h.queue, () => h.calls.length === 2); h.queue.cancel(waiting); h.queue.cancel(first); await until(h.queue, () => h.queue.stats().activeTasks === 0);
  assert.equal(h.calls.length, 2); assert.ok(h.calls.every(c => c.signal.aborted)); assert.equal(current(h.queue, waiting).state, "cancelled"); assert.deepEqual(h.queue.stats().imageSlots, { active: 0, queued: 0 }); assert.equal(h.queue.stats().timers, 0); h.queue.dispose();
});
test("cancellation rejects ignored signals and late bytes never change final progress", async () => {
  let release!: (value: Uint8Array) => void;
  const h = harness({ bytes: async () => new Promise(resolve => { release = resolve; }) }); const id = h.queue.add(plan({ chapters: [chapters[0]], options: { ...DEFAULT_DOWNLOAD_OPTIONS, imageConcurrency: 1 } }));
  await until(h.queue, () => h.calls.length === 1); h.queue.cancel(id); await until(h.queue, () => h.queue.stats().activeTasks === 0); release(png()); await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(current(h.queue, id).successfulPages, 0); assert.equal(current(h.queue, id).state, "cancelled"); assert.equal(h.queue.stats().workers, 0); h.queue.dispose();
});
test("global task/image concurrency stays bounded across independent tasks", async () => {
  const h = harness({ bytes: async () => { await new Promise(resolve => setTimeout(resolve, 5)); return png(); } });
  const opts = { ...DEFAULT_DOWNLOAD_OPTIONS, runningTasks: 2, imageConcurrency: 3 };
  const a = h.queue.add(plan({ chapters: [chapters[0]], options: opts })), b = h.queue.add(plan({ chapters: [chapters[1]], options: opts })), c = h.queue.add(plan({ chapters: [chapters[2]], options: opts }));
  assert.equal(h.queue.stats().activeTasks, 2); assert.equal(current(h.queue, c).state, "waiting");
  await saveGenerated(h.queue, a); await saveGenerated(h.queue, b); await saveGenerated(h.queue, c); await until(h.queue, () => h.queue.stats().activeTasks === 0);
  assert.ok(h.maxActive() <= 3); assert.equal(h.saved.length, 3); h.queue.dispose();
});
test("save cancellation/quota errors keep only a bounded blob available for explicit retry", async () => {
  let saves = 0;
  const h = harness({ save: async () => { if (++saves === 1) throw new DOMException("quota", "QuotaExceededError"); } }); const id = h.queue.add(plan({ chapters: [chapters[0]] }));
  await saveGenerated(h.queue, id); assert.equal(current(h.queue, id).volumes[0].saveState, "save_failed"); assert.equal(h.queue.stats().blobs, 1);
  await h.queue.save(id, current(h.queue, id).volumes[0].id); await until(h.queue, () => h.queue.stats().activeTasks === 0); assert.equal(current(h.queue, id).volumes[0].saveState, "initiated"); h.queue.dispose();
});
test("discard and dispose release all pending blobs, listeners, retry timers and Workers", async () => {
  const h = harness(), id = h.queue.add(plan({ chapters: [chapters[0]] })); await until(h.queue, () => h.queue.stats().blobs === 1); h.queue.discard(id, current(h.queue, id).volumes[0].id); await until(h.queue, () => h.queue.stats().activeTasks === 0);
  assert.equal(current(h.queue, id).discardedVolumes, true); assert.equal(h.saved.length, 0); h.queue.dispose(); assert.equal(h.queue.stats().listeners, 0); assert.equal(h.queue.stats().bufferedBytes, 0); assert.equal(h.queue.stats().workers, 0);
});
test("directory streaming confirms writable close and removes only owned failed files", async () => {
  const existing = new Set(["user.zip"]), removed: string[] = []; let writes = 0, closes = 0, aborts = 0;
  const directory: DownloadDirectory = { async getFileHandle(name, options) { if (!existing.has(name) && !options?.create) throw new DOMException("missing", "NotFoundError"); existing.add(name); return { async createWritable() { return { async write() { writes++; }, async close() { closes++; }, async abort() { aborts++; } }; } }; }, async removeEntry(name) { removed.push(name); existing.delete(name); } };
  await assert.rejects(directoryZipSink(directory, "user.zip", MiB), expectCode("SAVE_FAILED"));
  const sink = await directoryZipSink(directory, "new.zip", MiB); await sink.write(png()); assert.equal((await sink.close()).saved, true); await sink.abort(); assert.equal(closes, 1); assert.equal(writes, 1); assert.deepEqual(removed, []);
  const failed = await directoryZipSink(directory, "failed.zip", MiB); await failed.write(png()); await failed.abort(); assert.deepEqual(removed, ["failed.zip"]); assert.equal(aborts, 1); assert.ok(existing.has("user.zip")); assert.ok(existing.has("new.zip"));
});
test("Worker failures are fatal and dispose the sink rather than returning a success archive", async () => {
  let disposed = 0;
  const h = harness({ packer: () => ({ async add() { throw new DownloadError("WORKER_FAILED"); }, async finish() { throw Error("must not finish"); }, dispose() { disposed++; } }) });
  const id = h.queue.add(plan({ chapters: [chapters[0]] })); await until(h.queue, () => h.queue.stats().activeTasks === 0);
  assert.equal(current(h.queue, id).error?.code, "WORKER_FAILED"); assert.equal(h.saved.length, 0); assert.equal(disposed, 1); assert.equal(h.abortedSinks(), 1); h.queue.dispose();
});

class FakeWorker extends EventTarget implements ZipWorkerLike {
  terminated = 0;
  listeners = 0;
  last?: ZipWorkerRequest;
  override addEventListener(type: string, callback: EventListener) { this.listeners++; super.addEventListener(type, callback); }
  override removeEventListener(type: string, callback: EventListener) { this.listeners--; super.removeEventListener(type, callback); }
  postMessage(message: ZipWorkerRequest) { this.last = message; if (message.type === "open") queueMicrotask(() => this.reply({ protocol: ZIP_WORKER_PROTOCOL, session: message.session, type: "ack", request: message.request })); }
  reply(message: ZipWorkerResponse) { this.dispatchEvent(new MessageEvent("message", { data: message })); }
  terminate() { this.terminated++; }
}
test("Worker protocol backpressure waits for the sink and ignores another session", async () => {
  const worker = new FakeWorker(), controller = new AbortController(); let wrote = false, allow!: () => void;
  const sink: ZipSink = { async write() { await new Promise<void>(resolve => { allow = resolve; }); wrote = true; }, async close() { return { bytes: 1, saved: false }; }, async abort() {} };
  const packer = new WorkerZipPacker(worker, sink, controller.signal, { volumeBytes: MiB, entries: 2 });
  const promise = packer.add("ok.png", png(), controller.signal); await new Promise(resolve => setTimeout(resolve, 1));
  const request = worker.last!;
  worker.reply({ protocol: ZIP_WORKER_PROTOCOL, session: "foreign", type: "ack", request: request.request });
  worker.reply({ protocol: ZIP_WORKER_PROTOCOL, session: request.session, type: "chunk", bytes: png().buffer, final: false });
  worker.reply({ protocol: ZIP_WORKER_PROTOCOL, session: request.session, type: "ack", request: request.request, sha256: digest(png()) });
  let resolved = false; void promise.then(() => { resolved = true; }); await new Promise(resolve => setTimeout(resolve, 2)); assert.equal(resolved, false); allow(); await promise; assert.equal(wrote, true);
  packer.dispose(); assert.equal(worker.terminated, 1); assert.equal(worker.listeners, 0);
});
test("Worker error/messageerror and cancellation reject pending work and remove every listener", async () => {
  for (const kind of ["error", "messageerror", "abort"]) {
    const worker = new FakeWorker(), controller = new AbortController(), sink = new BlobZipSink(MiB);
    const packer = new WorkerZipPacker(worker, sink, controller.signal, { volumeBytes: MiB, entries: 2 });
    const promise = packer.add("ok.png", png(), controller.signal); await new Promise(resolve => setTimeout(resolve, 1));
    if (kind === "abort") controller.abort(); else worker.dispatchEvent(new Event(kind));
    await assert.rejects(promise); assert.equal(worker.terminated, 1); assert.equal(worker.listeners, 0); packer.dispose();
  }
});

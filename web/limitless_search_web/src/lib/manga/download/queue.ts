import { MangaRequestSemaphore } from "../client";
import { MangaRequestError, normalizeError } from "../errors";
import { sameOriginalItem } from "../library-validation";
import { validateImageBytes } from "../media";
import { MANGA_SOURCES } from "../sources";
import { chapterKey, type ChapterImages, type MangaChapter, type MangaItem, type MangaImage, type Operation } from "../types";
import { DOWNLOAD_BOUNDS, zipEntryBudget, volumeImageBudget } from "./limits";
import { downloadNames, imageFileName } from "./names";
import { downloadPages } from "./pages";
import { downloadPlanKey, validateDownloadPlan } from "./selection";
import { saveError, type DownloadDirectory } from "./save";
import { DownloadError, type DownloadChapterResult, type DownloadDependencies, type DownloadFailure, type DownloadPageResult, type DownloadPlan, type DownloadTaskSnapshot, type DownloadVolume, type ZipPacker, type ZipSink } from "./types";

const pageKey = (image: MangaImage) => JSON.stringify([image.providerId, image.itemId, image.chapterId, image.imageId]);
const terminal = (state: DownloadTaskSnapshot["state"]) => ["complete", "incomplete", "failed", "cancelled"].includes(state);
type RetryImage = { image: MangaImage; chapter: MangaChapter };
interface Task {
  key: string;
  plan: DownloadPlan;
  snapshot: DownloadTaskSnapshot;
  controller: AbortController;
  directory?: DownloadDirectory;
  running: boolean;
  names?: Awaited<ReturnType<typeof downloadNames>>;
  packer?: ZipPacker;
  sink?: ZipSink;
  volumePages: DownloadPageResult[];
  volumeBudget: number;
  bufferedBytes: number;
  prefetchedBytes: number;
  pendingVolume?: { blob?: Blob; volume: DownloadVolume; resolve: () => void };
  review?: (decision: "retry" | "finish") => void;
  successes: Set<string>;
  retryImages: Map<string, RetryImage>;
  references: Map<string, ChapterImages>;
  imageAttempts: Map<string, number>;
  chapterAttempts: Map<string, number>;
  reparses: Map<string, number>;
  reparseJobs: Map<string, Promise<ChapterImages>>;
  parsed: Set<string>;
  zipAttempt?: number;
  fatal?: DownloadFailure;
  metadataBytes: number;
}

/** Reject ignored AbortSignals too; late adapter/Worker callbacks cannot publish results. */
function abortable<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) { abort(); return; }
    signal.addEventListener("abort", abort, { once: true });
    Promise.resolve().then(work).then(value => { if (signal.aborted) reject(signal.reason); else resolve(value); }, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

export class MangaDownloadQueue {
  private readonly tasks: Task[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly slots = new MangaRequestSemaphore(DOWNLOAD_BOUNDS.imageConcurrency);
  private readonly cooldown = new Map<string, number>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private runningLimit = 1;
  private requests = 0;
  private disposed = false;
  private revision = 0;
  private owners = 0;
  private cached: readonly DownloadTaskSnapshot[] = [];
  constructor(private readonly deps: DownloadDependencies) {}
  retain(): () => void { this.owners++; return () => { this.owners--; queueMicrotask(() => { if (!this.owners) this.dispose(); }); }; }
  private now = () => (this.deps.now ?? Date.now)();
  subscribe = (callback: () => void) => { this.listeners.add(callback); return () => { this.listeners.delete(callback); }; };
  snapshot = () => this.cached;
  private changed() {
    this.revision++;
    this.cached = this.tasks.map(t => structuredClone(t.snapshot));
    for (const listener of this.listeners) listener();
  }
  stats() {
    return { revision: this.revision, disposed: this.disposed, tasks: this.tasks.length, activeTasks: this.tasks.filter(t => t.running).length,
      requests: this.requests, imageSlots: this.slots.stats(), workers: this.tasks.filter(t => t.packer).length,
      bufferedBytes: this.tasks.reduce((n, t) => n + t.bufferedBytes, 0), prefetchedBytes: this.tasks.reduce((n, t) => n + t.prefetchedBytes, 0),
      blobs: this.tasks.filter(t => t.pendingVolume?.blob).length, listeners: this.listeners.size, timers: this.timers.size };
  }
  add(input: DownloadPlan, directory?: DownloadDirectory): string {
    if (this.disposed) throw new DownloadError("QUEUE_FULL");
    const plan = validateDownloadPlan(input), key = downloadPlanKey(plan.item, plan.chapters);
    const denied = this.deps.sourcePermission?.(plan.item.providerId); if (denied) throw denied;
    const existing = this.tasks.find(t => t.key === key);
    if (existing) return existing.snapshot.id;
    if (this.tasks.length >= DOWNLOAD_BOUNDS.queuedTasks) throw new DownloadError("QUEUE_FULL");
    const adapter = this.deps.adapter(plan.item.providerId);
    if (!adapter?.imageBytes || !adapter.chapterImages || !adapter.catalog || !adapter.detail) throw new DownloadError("ACCESS_RESTRICTED");
    const id = crypto.randomUUID();
    const task: Task = { key, plan, directory, controller: new AbortController(), running: false,
      snapshot: { id, item: plan.item, options: plan.options, state: "waiting", chapters: plan.chapters.map(chapter => ({ chapter, state: "pending", successfulPages: 0 })), resolvedChapters: 0, successfulPages: 0, discoveredPages: 0, receivedBytes: 0, failures: [], volumes: [], canRetry: false, createdAt: new Date(this.now()).toISOString(), streaming: !!directory, discardedVolumes: false },
      volumePages: [], volumeBudget: 0, bufferedBytes: 0, prefetchedBytes: 0, successes: new Set(), retryImages: new Map(), references: new Map(), imageAttempts: new Map(), chapterAttempts: new Map(), reparses: new Map(), reparseJobs: new Map(), parsed: new Set(), metadataBytes: 0 };
    this.tasks.push(task); this.runningLimit = plan.options.runningTasks; this.changed(); this.pump();
    return id;
  }
  private pump() {
    if (this.disposed) return;
    for (const task of this.tasks) {
      if (this.tasks.filter(t => t.running).length >= this.runningLimit) break;
      if (!task.running && task.snapshot.state === "waiting") { task.running = true; void this.run(task); }
    }
  }
  cancel(id: string, reason?: MangaRequestError): void {
    const task = this.tasks.find(t => t.snapshot.id === id);
    if (!task || (terminal(task.snapshot.state) && !task.running)) return;
    task.snapshot.state = "cancelled"; task.snapshot.activity = undefined; task.snapshot.canRetry = false;
    if (reason) task.snapshot.error = { error: reason.diagnostic, attempts: 0, retryable: false };
    task.snapshot.finishedAt = new Date(this.now()).toISOString(); task.controller.abort(reason); task.packer?.dispose(); task.packer = undefined;
    if (task.pendingVolume) { task.pendingVolume.blob = undefined; if (task.pendingVolume.volume.saveState !== "initiated") task.pendingVolume.volume.saveState = "discarded"; task.pendingVolume.resolve(); task.pendingVolume = undefined; }
    task.bufferedBytes = 0; task.review = undefined; this.changed(); this.pump();
  }
  cancelAll(): void { for (const task of this.tasks) this.cancel(task.snapshot.id); }
  cancelSource(providerId: MangaItem["providerId"], reason: MangaRequestError): void {
    for (const task of this.tasks) if (task.plan.item.providerId === providerId && (!terminal(task.snapshot.state) || task.snapshot.activity)) this.cancel(task.snapshot.id, reason);
  }
  remove(id: string): void {
    const index = this.tasks.findIndex(t => t.snapshot.id === id);
    if (index < 0) return;
    this.cancel(id); this.tasks.splice(index, 1); this.changed(); this.pump();
  }
  retry(id: string): void { const task = this.tasks.find(t => t.snapshot.id === id); if (task?.snapshot.canRetry && task.review) { task.review("retry"); task.review = undefined; } }
  finishIncomplete(id: string): void { const task = this.tasks.find(t => t.snapshot.id === id); task?.review?.("finish"); if (task) task.review = undefined; }
  async save(id: string, volumeId: string): Promise<void> {
    const task = this.tasks.find(t => t.snapshot.id === id), pending = task?.pendingVolume;
    if (!task || !pending?.blob || pending.volume.id !== volumeId || pending.volume.saveState === "saving") return;
    pending.volume.saveState = "saving"; pending.volume.saveError = undefined; this.changed();
    try {
      await this.deps.saveBlob(pending.blob, pending.volume.name, task.controller.signal);
      task.controller.signal.throwIfAborted(); pending.volume.saveState = "initiated";
      pending.blob = undefined; task.bufferedBytes = 0; pending.resolve();
    } catch (error) {
      if (!task.controller.signal.aborted) { const failure = saveError(error); pending.volume.saveState = failure.code === "SAVE_CANCELLED" ? "save_cancelled" : "save_failed"; pending.volume.saveError = failure.code; }
    } finally { this.changed(); }
  }
  discard(id: string, volumeId: string): void {
    const task = this.tasks.find(t => t.snapshot.id === id), pending = task?.pendingVolume;
    if (!task || !pending || pending.volume.id !== volumeId || pending.volume.saveState === "saving") return;
    pending.volume.saveState = "discarded"; pending.blob = undefined; task.bufferedBytes = 0; task.snapshot.discardedVolumes = true; pending.resolve(); this.changed();
  }
  private async delay(until: number, signal: AbortSignal) {
    const ms = until - this.now(); if (ms <= 0) { signal.throwIfAborted(); return; }
    await new Promise<void>((resolve, reject) => {
      const clean = () => { clearTimeout(timer); this.timers.delete(timer); signal.removeEventListener("abort", abort); };
      const abort = () => { clean(); reject(signal.reason); };
      const timer = setTimeout(() => { clean(); resolve(); }, ms); this.timers.add(timer);
      signal.addEventListener("abort", abort, { once: true }); if (signal.aborted) abort();
    });
  }
  private async operation<T>(task: Task, operation: Operation, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const signal = task.controller.signal, id = task.plan.item.providerId;
    await this.delay(this.cooldown.get(id) ?? 0, signal);
    let release: (() => void) | undefined;
    if (operation === "imageBytes") {
      for (;;) {
        release = await this.slots.acquire(signal);
        if ((this.cooldown.get(id) ?? 0) <= this.now()) break;
        release(); release = undefined; await this.delay(this.cooldown.get(id)!, signal);
      }
    }
    this.requests++;
    try { return await abortable(signal, () => this.deps.operation(id, operation, signal, work)); }
    catch (error) {
      const safe = normalizeError(error, id, operation);
      // A challenge applies to the site. Do not keep requesting every page of a large ZIP.
      if (safe.code === "CLOUDFLARE_CHALLENGE" && !task.controller.signal.aborted) task.controller.abort(error);
      if (safe.retryAfterMs) this.cooldown.set(id, Math.max(this.cooldown.get(id) ?? 0, this.now() + safe.retryAfterMs));
      throw error;
    } finally { this.requests--; release?.(); }
  }
  private failure(task: Task, error: unknown, chapter?: MangaChapter, image?: MangaImage, attempts = 0): DownloadFailure {
    if (error instanceof DownloadError) return { code: error.code, chapterId: chapter?.chapterId, imageId: image?.imageId, pageIndex: image?.pageIndex, attempts, retryable: false };
    const safe = normalizeError(error, task.plan.item.providerId, image ? "imageBytes" : "chapterImages");
    return { error: safe, ...(safe.code === "IMAGE_TOO_LARGE" ? { code: "IMAGE_LIMIT" as const } : {}), chapterId: chapter?.chapterId, imageId: image?.imageId, pageIndex: image?.pageIndex, attempts, retryable: safe.retryable && attempts < 1 + task.plan.options.retries, retryAt: safe.retryAfterMs ? this.now() + safe.retryAfterMs : undefined };
  }
  private recordFailure(task: Task, failure: DownloadFailure): void {
    const failures = [...task.snapshot.failures].filter(f => !(f.chapterId === failure.chapterId && f.imageId === failure.imageId && f.pageIndex === failure.pageIndex && f.code === failure.code));
    failures.push(failure); task.snapshot.failures = failures; this.updateChapters(task); this.changed();
  }
  private updateChapters(task: Task): void {
    for (const result of task.snapshot.chapters) {
      if (!task.parsed.has(chapterKey(result.chapter)) && result.state === "pending") continue;
      result.state = task.snapshot.failures.some(f => f.chapterId === result.chapter.chapterId) ? result.successfulPages ? "incomplete" : "failed" : result.expectedPages !== undefined && result.successfulPages === result.expectedPages ? "complete" : "pending";
    }
    task.snapshot.canRetry = task.snapshot.failures.some(f => f.retryable);
  }
  private result(task: Task, chapter: MangaChapter): DownloadChapterResult { return task.snapshot.chapters.find(r => chapterKey(r.chapter) === chapterKey(chapter))!; }
  private async parseChapter(task: Task, chapter: MangaChapter): Promise<ChapterImages> {
    const key = chapterKey(chapter), adapter = this.deps.adapter(chapter.providerId)!;
    task.chapterAttempts.set(key, (task.chapterAttempts.get(key) ?? 0) + 1);
    return this.operation(task, "chapterImages", signal => adapter.chapterImages!(chapter, { signal }));
  }
  private async resolveChapter(task: Task, chapter: MangaChapter): Promise<void> {
    const key = chapterKey(chapter); task.snapshot.state = "resolving"; this.changed();
    try {
      const data = await this.parseChapter(task, chapter), checked = downloadPages(data, chapter);
      if (!task.parsed.has(key)) {
        task.parsed.add(key); task.snapshot.resolvedChapters++; task.snapshot.discoveredPages += checked.expectedPages ?? 0;
        if (task.snapshot.discoveredPages > DOWNLOAD_BOUNDS.pages) throw new DownloadError("PAGE_LIMIT");
        const metadataBytes = new TextEncoder().encode(JSON.stringify(data)).length;
        task.metadataBytes += metadataBytes;
        if (task.metadataBytes > DOWNLOAD_BOUNDS.metadataBytes) throw new DownloadError("METADATA_LIMIT");
      }
      this.result(task, chapter).expectedPages = checked.expectedPages;
      task.references.set(key, data);
      for (const failure of checked.failures) this.recordFailure(task, failure);
      task.snapshot.state = "downloading"; this.changed();
      await this.fetchPages(task, chapter, checked.images);
      this.updateChapters(task); this.changed();
    } catch (error) {
      if (task.controller.signal.aborted || error instanceof DownloadError && ["IMAGE_LIMIT", "TASK_LIMIT", "PAGE_LIMIT", "METADATA_LIMIT", "IDENTITY_MISMATCH", "ZIP_LIMIT", "WORKER_FAILED", "SAVE_FAILED", "SAVE_QUOTA", "SAVE_CANCELLED"].includes(error.code)) throw error;
      this.result(task, chapter).state = "failed";
      this.recordFailure(task, this.failure(task, error, chapter, undefined, task.chapterAttempts.get(key)));
    }
  }
  private async reparse(task: Task, chapter: MangaChapter): Promise<ChapterImages> {
    const key = chapterKey(chapter), pending = task.reparseJobs.get(key); if (pending) return pending;
    const count = task.reparses.get(key) ?? 0;
    if (count >= DOWNLOAD_BOUNDS.reparses) throw new MangaRequestError(chapter.providerId, "imageBytes", "EXPIRED_IMAGE");
    task.reparses.set(key, count + 1);
    const promise = (async () => {
      const before = task.references.get(key)!, after = await this.parseChapter(task, chapter), checked = downloadPages(after, chapter);
      if (before.expectedPages !== after.expectedPages || before.images.length !== after.images.length || before.images.some((image, index) => image.imageId !== after.images[index]?.imageId || image.pageIndex !== after.images[index]?.pageIndex) || checked.images.length !== downloadPages(before, chapter).images.length) throw new DownloadError("IDENTITY_MISMATCH");
      task.references.set(key, after); return after;
    })();
    task.reparseJobs.set(key, promise);
    try { return await promise; } finally { task.reparseJobs.delete(key); }
  }
  private async fetchImage(task: Task, chapter: MangaChapter, initial: MangaImage) {
    const key = pageKey(initial), attempts = (task.imageAttempts.get(key) ?? 0) + 1;
    task.imageAttempts.set(key, attempts);
    const adapter = this.deps.adapter(chapter.providerId)!;
    let image = task.references.get(chapterKey(chapter))?.images.find(i => i.imageId === initial.imageId && i.pageIndex === initial.pageIndex) ?? initial;
    try {
      const read = async () => {
        if (image.address.expiresAt && Date.parse(image.address.expiresAt) <= this.now()) throw new MangaRequestError(chapter.providerId, "imageBytes", "EXPIRED_IMAGE");
        const bytes = await this.operation(task, "imageBytes", signal => adapter.imageBytes!(image, { signal }));
        task.controller.signal.throwIfAborted();
        if (bytes.bytes.length > DOWNLOAD_BOUNDS.imageBytes) throw new DownloadError("IMAGE_LIMIT");
        const format = validateImageBytes(image, bytes, true);
        task.snapshot.receivedBytes += bytes.bytes.length;
        if (task.snapshot.receivedBytes > task.plan.options.taskBytes) throw new DownloadError("TASK_LIMIT");
        return { ...bytes, format };
      };
      let result;
      try { result = await read(); }
      catch (error) {
        if (!(error instanceof MangaRequestError) || error.diagnostic.code !== "EXPIRED_IMAGE") throw error;
        const fresh = await this.reparse(task, chapter);
        const replacement = fresh.images.find(i => i.pageIndex === image.pageIndex && i.imageId === image.imageId);
        if (!replacement) throw new DownloadError("IDENTITY_MISMATCH");
        image = replacement; result = await read();
      }
      task.prefetchedBytes += result.bytes.length;
      return { result, image, attempts };
    } catch (error) {
      if (task.controller.signal.aborted) throw error;
      const failure = this.failure(task, error, chapter, image, attempts);
      if (failure.code === "IMAGE_LIMIT" || error instanceof DownloadError) { task.fatal = failure; task.controller.abort(error); throw error; }
      if (failure.error?.code === "EXPIRED_IMAGE" && (task.reparses.get(chapterKey(chapter)) ?? 0) >= DOWNLOAD_BOUNDS.reparses) failure.retryable = false;
      task.retryImages.set(key, { image, chapter }); this.recordFailure(task, failure);
      return { failure, image, attempts };
    }
  }
  private async fetchPages(task: Task, chapter: MangaChapter, images: readonly MangaImage[]): Promise<void> {
    // Only this bounded batch can hold downloaded-but-not-yet-packaged bytes, including while saving a volume.
    for (let start = 0; start < images.length; start += task.plan.options.imageConcurrency) {
      task.controller.signal.throwIfAborted();
      const jobs = images.slice(start, start + task.plan.options.imageConcurrency).filter(i => !task.successes.has(pageKey(i))).map(image => this.fetchImage(task, chapter, image));
      const outcomes = await Promise.allSettled(jobs);
      for (const outcome of outcomes) {
        task.controller.signal.throwIfAborted();
        if (outcome.status === "rejected") throw outcome.reason;
        const data = outcome.value;
        if ("result" in data && data.result) {
          const size = data.result.bytes.length;
          try { await this.commit(task, chapter, data.image, data.result, data.attempts); }
          finally { task.prefetchedBytes -= size; }
        }
      }
    }
  }
  private async openVolume(task: Task): Promise<void> {
    if (task.packer) return;
    const name = task.names!.volume(task.snapshot.volumes.length + 1);
    const sink = await abortable(task.controller.signal, async () => {
      const created = await this.deps.sink(name, task.plan.options.volumeBytes, task.directory);
      if (task.controller.signal.aborted) { await created.abort(); task.controller.signal.throwIfAborted(); }
      return created;
    });
    task.sink = sink;
    const tracked: ZipSink = {
      write: async bytes => { await sink.write(bytes); if (!task.directory) task.bufferedBytes += bytes.length; },
      close: () => sink.close(), abort: () => sink.abort(),
    };
    try { task.packer = this.deps.packer(tracked, task.controller.signal, { volumeBytes: task.plan.options.volumeBytes, entries: DOWNLOAD_BOUNDS.volumeEntries }); }
    catch { throw new DownloadError("WORKER_FAILED"); }
    this.changed();
  }
  private async commit(task: Task, chapter: MangaChapter, image: MangaImage, bytes: { bytes: Uint8Array; format: NonNullable<MangaImage["format"]> }, attempts: number) {
    const path = task.names!.folders.get(chapterKey(chapter))! + "/" + imageFileName(image.pageIndex, bytes.format);
    const size = bytes.bytes.length, budget = zipEntryBudget(path, size);
    if (budget > volumeImageBudget(task.plan.options.volumeBytes)) throw new DownloadError("ZIP_LIMIT");
    if (task.volumePages.length && (task.volumeBudget + budget > volumeImageBudget(task.plan.options.volumeBytes) || task.volumePages.length >= DOWNLOAD_BOUNDS.volumeEntries - 1)) await this.closeVolume(task, false);
    await this.openVolume(task); task.snapshot.state = "downloading";
    const result = await task.packer!.add(path, bytes.bytes, task.controller.signal);
    task.controller.signal.throwIfAborted();
    const key = pageKey(image); task.successes.add(key); task.retryImages.delete(key);
    task.snapshot.failures = task.snapshot.failures.filter(f => !(f.chapterId === image.chapterId && f.imageId === image.imageId && f.pageIndex === image.pageIndex && !f.code));
    task.volumePages.push({ providerId: image.providerId, itemId: image.itemId, chapterId: image.chapterId, imageId: image.imageId, pageIndex: image.pageIndex, path, bytes: size, format: bytes.format, sha256: result.sha256, attempts });
    task.volumeBudget += budget; task.snapshot.successfulPages++; this.result(task, chapter).successfulPages++;
    this.updateChapters(task); this.changed();
  }
  private outcome(task: Task): "complete" | "incomplete" | "failed" { return task.snapshot.failures.length ? task.snapshot.successfulPages ? "incomplete" : "failed" : "complete"; }
  private async closeVolume(task: Task, final: boolean) {
    await this.openVolume(task);
    const index = task.snapshot.volumes.length + 1, result = final ? this.outcome(task) : "part";
    const manifest = JSON.stringify({ schema: "limitless-manga-zip/v1", createdAt: new Date(this.now()).toISOString(), timezone: "Asia/Shanghai", browserOrigin: this.deps.origin,
      zip: { format: "ZIP32", compression: "STORE", zip64: false, maxEntries: DOWNLOAD_BOUNDS.volumeEntries, maxVolumeBytes: task.plan.options.volumeBytes, maxImageBytes: DOWNLOAD_BOUNDS.imageBytes, maxTaskBytes: task.plan.options.taskBytes },
      volume: { index, total: final ? index : null, final, result, previous: task.snapshot.volumes },
      source: MANGA_SOURCES.find(s => s.id === task.plan.item.providerId),
      item: task.plan.item,
      chapters: task.snapshot.chapters,
      task: { result: final ? result : "pending", successfulPages: task.snapshot.successfulPages, discoveredPages: task.snapshot.discoveredPages, receivedBytes: task.snapshot.receivedBytes, resolvedChapters: task.snapshot.resolvedChapters, selectedChapters: task.plan.chapters.length, discardedVolumes: task.snapshot.discardedVolumes },
      pages: [...task.volumePages].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0), failures: task.snapshot.failures,
    }, null, 2);
    if (new TextEncoder().encode(manifest).length > DOWNLOAD_BOUNDS.manifestBytes) throw new DownloadError("METADATA_LIMIT");
    task.snapshot.state = "packaging"; this.changed();
    await task.packer!.finish(manifest, task.controller.signal); task.packer = undefined;
    const output = await task.sink!.close(); task.sink = undefined;
    task.controller.signal.throwIfAborted();
    const volume: DownloadVolume = { id: `${task.snapshot.id}:${index}`, index, name: task.names!.volume(index), bytes: output.bytes, result, saveState: output.saved ? "saved" : "generated" };
    task.snapshot.volumes = [...task.snapshot.volumes, volume];
    task.volumePages = []; task.volumeBudget = 0;
    if (final) { task.snapshot.state = this.outcome(task); task.snapshot.finishedAt = new Date(this.now()).toISOString(); }
    if (output.blob) {
      task.bufferedBytes = output.blob.size; task.snapshot.activity = "waiting_save";
      await abortable(task.controller.signal, () => new Promise<void>(resolve => { task.pendingVolume = { blob: output.blob, volume, resolve }; this.changed(); }));
      task.pendingVolume = undefined;
    }
    task.bufferedBytes = 0; task.snapshot.activity = undefined; this.changed();
  }
  private async retryFailures(task: Task) {
    const failures = [...task.snapshot.failures].filter(f => f.retryable);
    task.snapshot.activity = "retry_wait"; task.snapshot.canRetry = false; this.changed();
    const chapterIds = new Set(failures.filter(f => !f.imageId).map(f => f.chapterId));
    for (const chapterId of chapterIds) {
      const chapter = task.plan.chapters.find(c => c.chapterId === chapterId)!;
      const last = failures.find(f => f.chapterId === chapterId)!;
      await this.delay(last.retryAt ?? 0, task.controller.signal);
      task.snapshot.failures = task.snapshot.failures.filter(f => f.chapterId !== chapterId || !!f.imageId);
      await this.resolveChapter(task, chapter);
    }
    const grouped = new Map<string, RetryImage[]>();
    for (const failure of failures.filter(f => f.imageId)) {
      const entry = [...task.retryImages.values()].find(e => e.image.chapterId === failure.chapterId && e.image.imageId === failure.imageId);
      if (!entry || task.successes.has(pageKey(entry.image))) continue;
      const key = chapterKey(entry.chapter); grouped.set(key, [...(grouped.get(key) ?? []), entry]);
    }
    for (const entries of grouped.values()) {
      const chapter = entries[0].chapter;
      // Rehydrate the adapter's bounded ownership cache, without inferring expiry from HTTP refusal.
      const before = task.references.get(chapterKey(chapter))!, after = await this.parseChapter(task, chapter), checked = downloadPages(after, chapter);
      if (before.expectedPages !== after.expectedPages || before.images.length !== after.images.length || before.images.some((image, i) => image.imageId !== after.images[i]?.imageId || image.pageIndex !== after.images[i]?.pageIndex) || checked.images.length !== downloadPages(before, chapter).images.length) throw new DownloadError("IDENTITY_MISMATCH");
      task.references.set(chapterKey(chapter), after);
      await this.fetchPages(task, chapter, entries.map(e => after.images.find(i => i.imageId === e.image.imageId && i.pageIndex === e.image.pageIndex)!).sort((a, b) => a.pageIndex - b.pageIndex));
    }
    task.snapshot.activity = undefined; this.updateChapters(task); this.changed();
  }
  private async run(task: Task) {
    const id = task.plan.item.providerId;
    task.zipAttempt = this.deps.diagnostics?.begin(id, "zip");
    try {
      task.names = await downloadNames(task.plan.item, task.plan.chapters, task.snapshot.id);
      task.controller.signal.throwIfAborted();
      const adapter = this.deps.adapter(id)!; task.snapshot.state = "resolving"; this.changed();
      const actual = await this.operation(task, "detail", signal => adapter.detail!(task.plan.item, { signal }));
      if (!sameOriginalItem(task.plan.item, actual)) throw new DownloadError("IDENTITY_MISMATCH");
      const catalog = await this.operation(task, "catalog", signal => adapter.catalog!(task.plan.item, { kind: "page", page: 1 }, { signal }));
      const verified = validateDownloadPlan({ ...task.plan, catalog });
      if (verified.chapters.some((c, i) => c.sourceOrder !== task.plan.chapters[i].sourceOrder || c.sectionId !== task.plan.chapters[i].sectionId)) throw new DownloadError("IDENTITY_MISMATCH");
      for (const chapter of task.plan.chapters) { task.controller.signal.throwIfAborted(); await this.resolveChapter(task, chapter); }
      while (task.snapshot.canRetry) {
        task.snapshot.activity = "retry_review"; this.changed();
        const decision = await abortable(task.controller.signal, () => new Promise<"retry" | "finish">(resolve => { task.review = resolve; }));
        task.review = undefined; task.snapshot.activity = undefined;
        if (decision === "finish") break;
        await this.retryFailures(task);
      }
      task.snapshot.canRetry = false; await this.closeVolume(task, true);
      this.deps.diagnostics?.record(id, "zip", this.outcome(task) === "complete" ? "success" : "partial", undefined, task.zipAttempt);
    } catch (error) {
      if (task.snapshot.state !== "cancelled") {
        task.snapshot.state = "failed"; task.snapshot.error = task.fatal ?? this.failure(task, task.controller.signal.aborted ? task.controller.signal.reason : error);
        task.snapshot.finishedAt = new Date(this.now()).toISOString(); task.snapshot.activity = undefined; task.snapshot.canRetry = false;
        this.deps.diagnostics?.record(id, "zip", "access_failed", task.snapshot.error.error ?? new MangaRequestError(id, "zip", "INVALID_IMAGE").diagnostic, task.zipAttempt);
      } else this.deps.diagnostics?.record(id, "zip", "cancelled", undefined, task.zipAttempt);
    } finally {
      task.controller.abort(); task.packer?.dispose(); task.packer = undefined; await task.sink?.abort().catch(() => {}); task.sink = undefined;
      task.volumePages = []; task.references.clear(); task.retryImages.clear(); task.reparseJobs.clear(); task.successes.clear(); task.imageAttempts.clear(); task.chapterAttempts.clear();
      task.pendingVolume = undefined; task.review = undefined; task.bufferedBytes = 0; task.prefetchedBytes = 0; task.running = false; this.changed(); this.pump();
    }
  }
  dispose(): void { if (this.disposed) return; this.disposed = true; this.cancelAll(); this.listeners.clear(); this.cooldown.clear(); for (const timer of this.timers) clearTimeout(timer); this.timers.clear(); }
}

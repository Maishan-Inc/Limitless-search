import { decodeItemId, encodeItemId, isProviderId } from "./routes";
import { isLanguage } from "../locale";
import { chapterKey, itemKey, type ChapterIdentity, type MangaImage, type ItemIdentity } from "./types";
import { notifyMangaLocalChange, withMangaLocalLock } from "./local-events";

export interface ReaderSettings { version: 1; mode: "three" | "continuous" | "single"; direction: "ltr" | "rtl"; width: "fit" | "comfortable" | "wide"; background: "theme" | "paper" | "dark"; }
export const DEFAULT_READER_SETTINGS: ReaderSettings = { version: 1, mode: "three", direction: "ltr", width: "comfortable", background: "theme" };
export const READER_SETTINGS_KEY = "limitless:manga:reader-settings:v1";
export const READER_PROGRESS_KEY = "limitless:manga:reader-progress:v1";
export const READER_STORAGE_LIMITS = { records: 60, identity: 8192, pages: 5000, bytes: 2 * 1024 * 1024 } as const;
export interface ReadingProgress extends ChapterIdentity { version: 1; sourceId?: string; imageId: string; pageIndex: number; pageCount: number; offset: number; updatedAt: number; }
export interface LocalStorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void; }
const member = (value: unknown, choices: readonly string[]) => typeof value === "string" && choices.includes(value);
export function validLocalId(value: unknown, routed = false): value is string {
  if (typeof value !== "string" || !value || value.length > READER_STORAGE_LIMITS.identity || /[\u0000-\u001f\u007f]/.test(value)) return false;
  // TextEncoder replaces unpaired surrogates; never persist an ID that changes on a route round trip.
  return routed ? decodeItemId(encodeItemId(value)) === value : new TextDecoder().decode(new TextEncoder().encode(value)) === value;
}
export function validLocalItem(value: unknown): value is ItemIdentity & { sourceId?: string } {
  if (!value || typeof value !== "object") return false;
  const v = value as ItemIdentity & { sourceId?: string };
  return isProviderId(v.providerId) && validLocalId(v.itemId, true) && (v.contentLanguage === undefined || isLanguage(v.contentLanguage)) && (v.sourceId === undefined || validLocalId(v.sourceId));
}
/** Preserve an optional original source ID alongside the shared canonical item key. */
export function localItemKey(item: ItemIdentity & { sourceId?: string }): string {
  return JSON.stringify([itemKey(item), item.sourceId ?? null]);
}
export function parseReaderSettings(raw: string | null): ReaderSettings {
  try {
    const value = JSON.parse(raw ?? "null");
    if (value?.version === 1 && member(value.mode, ["three", "continuous", "single"]) && member(value.direction, ["ltr", "rtl"]) && member(value.width, ["fit", "comfortable", "wide"]) && member(value.background, ["theme", "paper", "dark"])) return value;
  } catch {}
  return { ...DEFAULT_READER_SETTINGS };
}
export function validProgress(value: unknown): value is ReadingProgress {
  if (!value || typeof value !== "object") return false;
  const v = value as ReadingProgress;
  return v.version === 1 && validLocalItem(v) && validLocalId(v.chapterId, true) && validLocalId(v.imageId) && Number.isSafeInteger(v.pageIndex) && v.pageIndex >= 0 && Number.isSafeInteger(v.pageCount) && v.pageCount > v.pageIndex && v.pageCount <= READER_STORAGE_LIMITS.pages && Number.isFinite(v.offset) && v.offset >= 0 && v.offset <= 1 && Number.isFinite(v.updatedAt) && v.updatedAt > 0;
}
export function progressRecords(storage: LocalStorageLike): ReadingProgress[] {
  try {
    const raw = storage.getItem(READER_PROGRESS_KEY);
    if (raw && (raw.length > READER_STORAGE_LIMITS.bytes || new TextEncoder().encode(raw).length > READER_STORAGE_LIMITS.bytes)) return [];
    const value = JSON.parse(raw ?? "null");
    return value?.version === 1 && Array.isArray(value.records) ? value.records.filter(validProgress).slice(0, READER_STORAGE_LIMITS.records) : [];
  } catch { return []; }
}
export function readProgress(storage: LocalStorageLike, item: ItemIdentity, sourceId?: string): ReadingProgress | undefined {
  return progressRecords(storage).find(p => localItemKey(p) === localItemKey({ ...item, sourceId }));
}
export function restoreProgress(progress: ReadingProgress | undefined, identity: ChapterIdentity, images: readonly MangaImage[]): { page: number; offset: number } {
  if (!progress || !validProgress(progress) || chapterKey(progress) !== chapterKey(identity) || progress.pageCount !== images.length) return { page: 0, offset: 0 };
  const page = images.findIndex(i => chapterKey(i) === chapterKey(identity) && i.imageId === progress.imageId && i.pageIndex === progress.pageIndex);
  return page >= 0 ? { page, offset: progress.offset } : { page: 0, offset: 0 };
}
export type ResumeCheck = { state: "valid"; page: number; offset: number } | { state: "missing" | "identity_changed" | "content_changed" };
export function checkProgressResume(progress: ReadingProgress | undefined, identity: ChapterIdentity, images: readonly MangaImage[], sourceId?: string): ResumeCheck {
  if (!progress) return { state: "missing" };
  if (!validProgress(progress) || chapterKey(progress) !== chapterKey(identity) || progress.sourceId !== sourceId) return { state: "identity_changed" };
  const page = images.findIndex(i => chapterKey(i) === chapterKey(identity) && i.imageId === progress.imageId && i.pageIndex === progress.pageIndex);
  if (progress.pageCount !== images.length || page < 0) return { state: "content_changed" };
  return { state: "valid", page, offset: progress.offset };
}
export function writeProgress(storage: LocalStorageLike, value: ReadingProgress): boolean {
  if (!validProgress(value)) return false;
  try {
    const before = progressRecords(storage);
    if (before.some(p => localItemKey(p) === localItemKey(value) && p.updatedAt > value.updatedAt)) return true;
    const records = before.filter(p => localItemKey(p) !== localItemKey(value));
    const raw = JSON.stringify({ version: 1, records: [value, ...records].slice(0, READER_STORAGE_LIMITS.records) });
    if (new TextEncoder().encode(raw).length > READER_STORAGE_LIMITS.bytes) return false;
    storage.setItem(READER_PROGRESS_KEY, raw); notifyMangaLocalChange(READER_PROGRESS_KEY); return true;
  } catch { return false; }
}
/** Coalesces scroll writes; final flush on pagehide/unmount preserves the last observed position. */
export class ProgressWriter {
  private pending?: ReadingProgress;
  private queued = new Set<ReadingProgress>();
  private timer?: ReturnType<typeof setTimeout>;
  private disposed = false;
  constructor(private readonly storage: LocalStorageLike, private readonly report: (ok: boolean) => void, private readonly delay = 800) {}
  schedule(value: ReadingProgress) { if (this.disposed) return; this.pending = value; this.timer ??= setTimeout(() => this.flush(), this.delay); }
  flush() {
    if (this.timer) clearTimeout(this.timer); this.timer = undefined;
    if (this.pending) {
      const value = this.pending; this.pending = undefined;
      this.queued.add(value);
      void withMangaLocalLock(() => this.queued.delete(value) ? writeProgress(this.storage, value) : undefined).then(ok => { if (!this.disposed && ok !== undefined) this.report(ok); }).catch(() => { this.queued.delete(value); if (!this.disposed) this.report(false); });
    }
  }
  /** An unloading document cannot wait for Web Locks; reread and commit before returning. */
  flushNow() {
    if (this.timer) clearTimeout(this.timer); this.timer = undefined;
    const latest = new Map<string, ReadingProgress>();
    for (const value of [...this.queued, ...(this.pending ? [this.pending] : [])]) {
      const key = localItemKey(value), before = latest.get(key);
      if (!before || value.updatedAt >= before.updatedAt) latest.set(key, value);
    }
    this.queued.clear(); this.pending = undefined;
    for (const value of latest.values()) { const ok = writeProgress(this.storage, value); if (!this.disposed) this.report(ok); }
  }
  dispose() { if (this.disposed) return; this.disposed = true; this.flushNow(); }
}

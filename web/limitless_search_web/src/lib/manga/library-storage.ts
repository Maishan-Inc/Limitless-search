import { nodeSearchPayload } from "./node-protocol";
import { isProviderId, type MangaSearchContext } from "./routes";
import { READER_STORAGE_LIMITS, localItemKey, validLocalId, validLocalItem, type LocalStorageLike } from "./reader-storage";
import { notifyMangaLocalChange } from "./local-events";
import { MANGA_SOURCES } from "./sources";
import { isLanguage } from "../locale";
import { PROVIDER_IDS, type ContentLanguage, type MangaItem, type ProviderId, type ItemIdentity } from "./types";

export const BOOKSHELF_KEY = "limitless:manga:bookshelf:v1";
export const MANGA_HISTORY_KEY = "limitless:manga:search-history:v1";
export const LIBRARY_LIMITS = { shelf: READER_STORAGE_LIMITS.records, shelfBytes: 512 * 1024, title: 500, url: 8192, history: 40, historyBytes: 64 * 1024, keyword: 100, historyDays: 90 } as const;
/** Metadata snapshot of the existing MangaItem; chapters and progress stay in the original protocol. */
export interface BookshelfRecord { item: MangaItem; addedAt: number; }
export interface MangaHistoryRecord { category: "manga"; keyword: string; contentLanguage?: ContentLanguage; providers: ProviderId[]; submittedAt: number; }
export type LocalDataStatus = "ready" | "damaged" | "old_version" | "unavailable";
export interface LocalRecords<T> { records: T[]; status: LocalDataStatus; discarded: number; }
export type LocalWriteResult = { ok: true } | { ok: false; reason: "invalid" | "full" | "unavailable" | "quota" | "old_version" };
const byteLength = (value: string) => new TextEncoder().encode(value).length;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

export function validSourceUrl(value: unknown, providerId: ProviderId): value is string {
  if (typeof value !== "string" || !value || value.length > LIBRARY_LIMITS.url) return false;
  try { const url = new URL(value); return url.origin === MANGA_SOURCES.find(s => s.id === providerId)?.origin && !url.username && !url.password; } catch { return false; }
}
function coverUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > LIBRARY_LIMITS.url) return false;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; }
}
export function bookshelfItem(value: unknown): MangaItem | undefined {
  if (!object(value) || !validLocalItem(value) || typeof value.title !== "string" || !value.title.trim() || value.title.length > LIBRARY_LIMITS.title || !validSourceUrl(value.sourceUrl, value.providerId)) return;
  return { providerId: value.providerId, itemId: value.itemId, title: value.title, sourceUrl: value.sourceUrl,
    ...(isLanguage(value.contentLanguage) ? { contentLanguage: value.contentLanguage } : {}),
    ...(value.sourceId !== undefined ? { sourceId: value.sourceId } : {}), ...(coverUrl(value.coverUrl) ? { coverUrl: value.coverUrl } : {}) };
}
export function submittedMangaQuery(keyword: unknown, providers: unknown, contentLanguage: unknown = "zh"): { keyword: string; providers: ProviderId[]; contentLanguage: ContentLanguage } | undefined {
  if (typeof keyword !== "string" || !validLocalId(keyword.trim()) || keyword.trim().length > LIBRARY_LIMITS.keyword || /[\u0000-\u001f\u007f]/.test(keyword) || !Array.isArray(providers) || !providers.length || providers.some(id => typeof id !== "string" || !isProviderId(id))) return;
  const selected = PROVIDER_IDS.filter(id => providers.includes(id));
  if (!isLanguage(contentLanguage)) return;
  try { for (const id of selected) nodeSearchPayload(id, { keyword, contentLanguage, pagination: { kind: "page", page: 1 } }); } catch { return; }
  return { keyword: keyword.trim(), contentLanguage, providers: [...selected] };
}
export function mangaHistoryKey(record: Pick<MangaHistoryRecord, "category" | "keyword" | "providers" | "contentLanguage">): string {
  return JSON.stringify([record.category, record.keyword, PROVIDER_IDS.filter(id => record.providers.includes(id)), record.contentLanguage ?? "zh"]);
}
export function mangaHistoryContext(record: MangaHistoryRecord): MangaSearchContext | undefined {
  const query = record.category === "manga" && submittedMangaQuery(record.keyword, record.providers, record.contentLanguage ?? "zh");
  return query ? { ...query, pages: {} } : undefined;
}
function readRecords<T>(storage: LocalStorageLike, key: string, bytes: number, limit: number, parse: (value: unknown) => T | undefined, identity: (record: T) => string): LocalRecords<T> {
  let raw: string | null;
  try { raw = storage.getItem(key); } catch { return { records: [], status: "unavailable", discarded: 0 }; }
  if (raw === null) return { records: [], status: "ready", discarded: 0 };
  if (raw.length > bytes || byteLength(raw) > bytes) return { records: [], status: "damaged", discarded: 1 };
  try {
    const value: unknown = JSON.parse(raw);
    if (!object(value) || !Array.isArray(value.records)) return { records: [], status: "damaged", discarded: 1 };
    if (value.version !== 1) return { records: [], status: "old_version", discarded: value.records.length || 1 };
    const records: T[] = [], seen = new Set<string>(); let discarded = 0;
    for (const candidate of value.records) {
      const record = parse(candidate);
      if (!record || seen.has(identity(record)) || records.length >= limit) { discarded++; continue; }
      seen.add(identity(record)); records.push(record);
    }
    return { records, status: discarded ? "damaged" : "ready", discarded };
  } catch { return { records: [], status: "damaged", discarded: 1 }; }
}
export function readBookshelf(storage: LocalStorageLike): LocalRecords<BookshelfRecord> {
  return readRecords(storage, BOOKSHELF_KEY, LIBRARY_LIMITS.shelfBytes, LIBRARY_LIMITS.shelf, value => {
    if (!object(value) || typeof value.addedAt !== "number" || !Number.isFinite(value.addedAt) || value.addedAt <= 0) return;
    const item = bookshelfItem(value.item); return item ? { item, addedAt: value.addedAt } : undefined;
  }, record => localItemKey(record.item));
}
export function readMangaHistory(storage: LocalStorageLike, now = Date.now()): LocalRecords<MangaHistoryRecord> {
  return readRecords(storage, MANGA_HISTORY_KEY, LIBRARY_LIMITS.historyBytes, LIBRARY_LIMITS.history, value => {
    if (!object(value) || value.category !== "manga" || typeof value.submittedAt !== "number" || !Number.isFinite(value.submittedAt) || value.submittedAt <= 0 || value.submittedAt > now + 60_000 || now - value.submittedAt > LIBRARY_LIMITS.historyDays * 86400_000) return;
    const query = submittedMangaQuery(value.keyword, value.providers, value.contentLanguage ?? "zh"); return query ? { category: "manga", ...query, submittedAt: value.submittedAt } : undefined;
  }, mangaHistoryKey);
}
function writeRecords(storage: LocalStorageLike, key: string, records: unknown[], bytes: number): LocalWriteResult {
  const raw = JSON.stringify({ version: 1, records });
  if (byteLength(raw) > bytes) return { ok: false, reason: "full" };
  try { storage.setItem(key, raw); notifyMangaLocalChange(key); return { ok: true }; }
  catch (error) { return { ok: false, reason: error instanceof DOMException && error.name === "QuotaExceededError" ? "quota" : "unavailable" }; }
}
export function setBookshelfItem(storage: LocalStorageLike, value: MangaItem, present: boolean, now = Date.now()): LocalWriteResult {
  const item = bookshelfItem(value);
  if (!item) return { ok: false, reason: "invalid" };
  const view = readBookshelf(storage);
  if (view.status === "unavailable") return { ok: false, reason: "unavailable" };
  if (view.status === "old_version") return { ok: false, reason: "old_version" };
  const before = view.records.find(r => localItemKey(r.item) === localItemKey(item));
  const others = view.records.filter(r => localItemKey(r.item) !== localItemKey(item));
  if (present && !before && others.length >= LIBRARY_LIMITS.shelf) return { ok: false, reason: "full" };
  const records = present ? (before ? view.records.map(r => r === before ? { item, addedAt: before.addedAt } : r) : [{ item, addedAt: now }, ...others]) : others;
  return writeRecords(storage, BOOKSHELF_KEY, records, LIBRARY_LIMITS.shelfBytes);
}
export function removeBookshelfItem(storage: LocalStorageLike, item: ItemIdentity & { sourceId?: string }): LocalWriteResult {
  if (!validLocalItem(item)) return { ok: false, reason: "invalid" };
  const view = readBookshelf(storage);
  if (view.status === "unavailable") return { ok: false, reason: "unavailable" };
  if (view.status === "old_version") return { ok: false, reason: "old_version" };
  return writeRecords(storage, BOOKSHELF_KEY, view.records.filter(r => localItemKey(r.item) !== localItemKey(item)), LIBRARY_LIMITS.shelfBytes);
}
export function saveMangaHistory(storage: LocalStorageLike, context: MangaSearchContext, now = Date.now()): LocalWriteResult {
  const query = submittedMangaQuery(context.keyword, context.providers, context.contentLanguage ?? "zh");
  if (!query) return { ok: false, reason: "invalid" };
  const view = readMangaHistory(storage, now);
  if (view.status === "unavailable") return { ok: false, reason: "unavailable" };
  if (view.status === "old_version") return { ok: false, reason: "old_version" };
  const record: MangaHistoryRecord = { category: "manga", ...query, submittedAt: now };
  return writeRecords(storage, MANGA_HISTORY_KEY, [record, ...view.records.filter(r => mangaHistoryKey(r) !== mangaHistoryKey(record))].slice(0, LIBRARY_LIMITS.history), LIBRARY_LIMITS.historyBytes);
}
export function removeMangaHistory(storage: LocalStorageLike, record: MangaHistoryRecord): LocalWriteResult {
  const view = readMangaHistory(storage);
  if (view.status === "unavailable") return { ok: false, reason: "unavailable" };
  if (view.status === "old_version") return { ok: false, reason: "old_version" };
  return writeRecords(storage, MANGA_HISTORY_KEY, view.records.filter(r => mangaHistoryKey(r) !== mangaHistoryKey(record)), LIBRARY_LIMITS.historyBytes);
}
/** Called only by the confirmed clear action; the progress and cloud history keys are never touched. */
export function clearMangaLocalRecords(storage: LocalStorageLike, kind: "bookshelf" | "history"): LocalWriteResult {
  return writeRecords(storage, kind === "bookshelf" ? BOOKSHELF_KEY : MANGA_HISTORY_KEY, [], kind === "bookshelf" ? LIBRARY_LIMITS.shelfBytes : LIBRARY_LIMITS.historyBytes);
}
export function cleanMangaLocalRecords(storage: LocalStorageLike, kind: "bookshelf" | "history"): LocalWriteResult {
  const view = kind === "bookshelf" ? readBookshelf(storage) : readMangaHistory(storage);
  if (view.status === "unavailable") return { ok: false, reason: "unavailable" };
  return writeRecords(storage, kind === "bookshelf" ? BOOKSHELF_KEY : MANGA_HISTORY_KEY, view.records, kind === "bookshelf" ? LIBRARY_LIMITS.shelfBytes : LIBRARY_LIMITS.historyBytes);
}

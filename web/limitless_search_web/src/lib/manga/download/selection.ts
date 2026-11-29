import { readerChapters } from "../reader-core";
import { chapterKey, itemKey, type ChapterCatalog, type ChapterIdentity, type MangaChapter, type MangaItem } from "../types";
import { DOWNLOAD_BOUNDS, downloadOptions } from "./limits";
import { DownloadError, type DownloadPlan } from "./types";

export const chapterDownloadAvailable = (chapter: MangaChapter) => chapter.access !== "paid" && chapter.access !== "login_required" && chapter.expectedPages !== 0;
export function selectedChapters(catalog: ChapterCatalog, keys: ReadonlySet<string>): MangaChapter[] {
  return readerChapters(catalog).filter(chapter => keys.has(chapterKey(chapter)));
}
export function chapterRange(catalog: ChapterCatalog, first: ChapterIdentity, last: ChapterIdentity): MangaChapter[] {
  const chapters = readerChapters(catalog), a = chapters.findIndex(c => chapterKey(c) === chapterKey(first)), b = chapters.findIndex(c => chapterKey(c) === chapterKey(last));
  if (a < 0 || b < 0) throw new DownloadError("IDENTITY_MISMATCH");
  return chapters.slice(Math.min(a, b), Math.max(a, b) + 1).filter(chapterDownloadAvailable);
}
export function validateDownloadPlan(plan: DownloadPlan): DownloadPlan {
  if (itemKey(plan.item) !== itemKey(plan.catalog)) throw new DownloadError("IDENTITY_MISMATCH");
  if (plan.catalog.completeness !== "complete" || plan.catalog.pagination.hasMore !== false || plan.catalog.pagination.next) throw new DownloadError("CATALOG_INCOMPLETE");
  if (!plan.chapters.length) throw new DownloadError("NO_SELECTION");
  if (plan.chapters.length > DOWNLOAD_BOUNDS.chapters) throw new DownloadError("PAGE_LIMIT");
  let actual: MangaChapter[];
  try { actual = readerChapters(plan.catalog); } catch { throw new DownloadError("IDENTITY_MISMATCH"); }
  const wanted = new Set(plan.chapters.map(chapterKey));
  if (wanted.size !== plan.chapters.length) throw new DownloadError("IDENTITY_MISMATCH");
  const selected = actual.filter(c => wanted.has(chapterKey(c)));
  if (selected.length !== wanted.size) throw new DownloadError("IDENTITY_MISMATCH");
  if (selected.some(c => !chapterDownloadAvailable(c))) throw new DownloadError("ACCESS_RESTRICTED");
  const metadata = JSON.stringify({ item: plan.item, chapters: selected });
  if (new TextEncoder().encode(metadata).length > DOWNLOAD_BOUNDS.manifestBytes / 2) throw new DownloadError("METADATA_LIMIT");
  try { return { ...structuredClone(plan), chapters: structuredClone(selected), options: downloadOptions(plan.options) }; }
  catch (error) { if (error instanceof DownloadError) throw error; throw new DownloadError("INVALID_OPTIONS"); }
}
/** Original provider/item/source/chapter identities, never display titles or array indices. */
export function downloadPlanKey(item: MangaItem, chapters: readonly MangaChapter[]): string {
  return JSON.stringify([item.providerId, item.itemId, item.sourceId ?? null, chapters.map(chapterKey).sort()]);
}

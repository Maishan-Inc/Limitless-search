import { MangaRequestError } from "./errors";
import { validSourceUrl } from "./library-storage";
import { readerChapters, validateReaderPages } from "./reader-core";
import { itemKey, type MangaAdapter, type MangaItem, type MangaChapter, type MangaImage, type Operation, type ItemIdentity } from "./types";

export type ShelfVerification = { state: "ready"; chapter?: MangaChapter; images?: readonly MangaImage[] } | { state: "identity_changed" | "chapter_missing" };
type RunOperation = <T>(operation: Operation, work: (signal: AbortSignal) => Promise<T>) => Promise<T>;
export function sameOriginalItem(expected: ItemIdentity & { sourceId?: string }, actual: MangaItem): boolean {
  return itemKey(expected) === itemKey(actual) && validSourceUrl(actual.sourceUrl, expected.providerId) && (actual.sourceId === undefined || expected.sourceId === undefined || actual.sourceId === expected.sourceId);
}
/** No progress copy, image URL guessing, or title matching. Only the original adapter can qualify a resume. */
export async function verifyBookshelfItem(item: MangaItem, chapterId: string | undefined, adapter: MangaAdapter, signal: AbortSignal, run: RunOperation): Promise<ShelfVerification> {
  signal.throwIfAborted();
  if (!adapter.detail || !adapter.catalog || !adapter.chapterImages || adapter.providerId !== item.providerId) throw new MangaRequestError(item.providerId, "detail", "UNCONFIGURED");
  const actual = await run("detail", inner => adapter.detail!(item, { signal: inner }));
  signal.throwIfAborted();
  if (!sameOriginalItem(item, actual)) return { state: "identity_changed" };
  if (!chapterId) return { state: "ready" };
  const catalog = await run("catalog", inner => adapter.catalog!(item, { kind: "page", page: 1 }, { signal: inner }));
  signal.throwIfAborted();
  if (itemKey(catalog) !== itemKey(item)) return { state: "identity_changed" };
  const chapter = readerChapters(catalog).find(c => c.chapterId === chapterId);
  if (!chapter) return { state: "chapter_missing" };
  const identity = { ...item, chapterId };
  const pages = await run("chapterImages", inner => adapter.chapterImages!(identity, { signal: inner }));
  signal.throwIfAborted();
  return { state: "ready", chapter, images: validateReaderPages(pages, identity, chapter.expectedPages) };
}

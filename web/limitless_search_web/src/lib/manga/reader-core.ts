import { MangaRequestError } from "./errors";
import { chapterPageIssues } from "./media";
import { chapterKey, type ChapterCatalog, type ChapterIdentity, type ChapterImages, type MangaChapter, type MangaImage } from "./types";

export const READER_LIMITS = { concurrency: 3, mounted: 7, adjacent: 3, cache: 7, bytes: 64 * 1024 * 1024, retries: 2, pages: 5000 } as const;

export function readerChapters(catalog: ChapterCatalog): MangaChapter[] {
  const seen = new Set<string>();
  const chapters = catalog.sections.flatMap(section => section.chapters);
  for (const chapter of chapters) {
    const key = chapterKey(chapter);
    if (chapter.providerId !== catalog.providerId || chapter.itemId !== catalog.itemId || seen.has(key) || !Number.isSafeInteger(chapter.sourceOrder) || chapter.sourceOrder < 0)
      throw new MangaRequestError(catalog.providerId, "catalog", "PARSE_FAILED");
    seen.add(key);
  }
  // sourceOrder is the adapter's original order across sections; titles are never compared.
  return [...chapters].sort((a, b) => a.sourceOrder - b.sourceOrder);
}
export function chapterNeighbours(chapters: readonly MangaChapter[], identity: ChapterIdentity, complete: boolean) {
  const index = chapters.findIndex(chapter => chapterKey(chapter) === chapterKey(identity));
  return { current: chapters[index], previous: index > 0 ? chapters[index - 1] : undefined, next: index >= 0 ? chapters[index + 1] : undefined, first: complete && index === 0, last: complete && index === chapters.length - 1 };
}
export function validateReaderPages(data: ChapterImages, identity: ChapterIdentity, declared?: number): readonly MangaImage[] {
  const fail = () => { throw new MangaRequestError(identity.providerId, "chapterImages", "PARSE_FAILED"); };
  if (chapterKey(data) !== chapterKey(identity) || data.images.length > READER_LIMITS.pages || (declared !== undefined && data.expectedPages !== declared)) fail();
  if (!data.images.length && data.completeness === "complete" && !data.missingPageIndices.length && (!data.expectedPages || data.expectedPages === 0)) return [];
  if (!Number.isSafeInteger(data.expectedPages) || !data.expectedPages || data.expectedPages > READER_LIMITS.pages || !chapterPageIssues(data).complete) fail();
  const ids = new Set<string>();
  for (let i = 0; i < data.images.length; i++) {
    const image = data.images[i];
    // Reject a scrambled list instead of silently sorting an invalid response.
    if (image.pageIndex !== i || !image.imageId || ids.has(image.imageId)) fail();
    ids.add(image.imageId);
    let url: URL; try { url = new URL(image.url); } catch { fail(); return []; }
    if (url.protocol !== "https:" || url.username || url.password || url.hash) fail();
    if ((image.width !== undefined && (!Number.isFinite(image.width) || image.width <= 0)) || (image.height !== undefined && (!Number.isFinite(image.height) || image.height <= 0))) fail();
  }
  return data.images;
}
export type ReaderColumns = 1 | 2 | 3;
export function readerColumns(mode: "three" | "continuous" | "single", width: number): ReaderColumns {
  if (mode !== "three") return 1;
  if (width >= 1020) return 3;
  return width >= 660 ? 2 : 1;
}

export function readerWindow(page: number, count: number, columns: ReaderColumns = 1): number[] {
  if (columns > 1) {
    const rowStart = page - page % columns;
    const from = Math.max(0, rowStart - columns);
    return Array.from({ length: Math.min(count, rowStart + columns * 2) - from }, (_, i) => from + i);
  }
  const start = Math.max(0, page - READER_LIMITS.adjacent), end = Math.min(count - 1, page + READER_LIMITS.adjacent);
  return Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => start + i);
}
export function pageLayout(images: readonly MangaImage[], width: number, ratios: ReadonlyMap<number, number>, columns: ReaderColumns = 1) {
  const offsets = [0];
  const heights = images.map(image => Math.max(1, width / columns * (ratios.get(image.pageIndex) ?? (image.width && image.height ? image.height / image.width : 1.4))));
  for (let start = 0; start < heights.length; start += columns) {
    const height = Math.max(...heights.slice(start, start + columns));
    offsets.push(offsets[offsets.length - 1] + height);
  }
  return { offsets, heights, total: offsets[offsets.length - 1] };
}
export function pageAt(offsets: readonly number[], y: number): number {
  let low = 0, high = Math.max(0, offsets.length - 2);
  while (low < high) { const mid = Math.ceil((low + high) / 2); if (offsets[mid] <= y) low = mid; else high = mid - 1; }
  return low;
}
export function editingTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('input,textarea,select,button,a,[contenteditable=true],[role=dialog]');
}

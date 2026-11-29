import { chapterPageIssues } from "../media";
import { chapterKey, type ChapterImages, type MangaChapter, type MangaImage } from "../types";
import { DOWNLOAD_BOUNDS } from "./limits";
import { DownloadError, type DownloadFailure } from "./types";

export function downloadPages(data: ChapterImages, chapter: MangaChapter): { images: readonly MangaImage[]; failures: DownloadFailure[]; expectedPages?: number } {
  if (chapterKey(data) !== chapterKey(chapter)) throw new DownloadError("IDENTITY_MISMATCH");
  const failures: DownloadFailure[] = [];
  const fail = (code: DownloadFailure["code"], pageIndex?: number, imageId?: string) => failures.push({ code, chapterId: chapter.chapterId, pageIndex, imageId, attempts: 0, retryable: false });
  if (!data.images.length && data.expectedPages === 0) { fail("EMPTY_CHAPTER"); return { images: [], failures, expectedPages: 0 }; }
  if (data.images.length > DOWNLOAD_BOUNDS.chapterPages || (data.expectedPages !== undefined && data.expectedPages > DOWNLOAD_BOUNDS.chapterPages)) throw new DownloadError("PAGE_LIMIT");
  if (!Number.isSafeInteger(data.expectedPages) || !data.expectedPages || data.expectedPages < 0) { fail("UNKNOWN_PAGE_COUNT"); return { images: [], failures }; }
  if (chapter.expectedPages !== undefined && data.expectedPages !== chapter.expectedPages) throw new DownloadError("IDENTITY_MISMATCH");
  const expectedPages = data.expectedPages;
  const pageCounts = new Map<number, number>(), ids = new Map<string, number>();
  let previous = -1, scrambled = false;
  for (const image of data.images) {
    if (chapterKey(image) !== chapterKey(chapter) || !image.imageId || image.imageId.length > 8192 || !Number.isSafeInteger(image.pageIndex) || image.pageIndex < 0 || image.pageIndex >= expectedPages) throw new DownloadError("IDENTITY_MISMATCH");
    let url: URL; try { url = new URL(image.url); } catch { throw new DownloadError("IDENTITY_MISMATCH"); }
    if (url.protocol !== "https:" || url.username || url.password || url.hash) throw new DownloadError("IDENTITY_MISMATCH");
    if (image.pageIndex < previous) scrambled = true;
    previous = image.pageIndex;
    pageCounts.set(image.pageIndex, (pageCounts.get(image.pageIndex) ?? 0) + 1);
    ids.set(image.imageId, (ids.get(image.imageId) ?? 0) + 1);
  }
  if (scrambled) { fail("PAGE_ORDER"); return { images: [], failures, expectedPages }; }
  const issues = chapterPageIssues(data);
  const missing = new Set([...issues.missing, ...data.missingPageIndices]);
  for (const index of missing) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= expectedPages) throw new DownloadError("IDENTITY_MISMATCH");
    fail("MISSING_PAGE", index);
  }
  const images = data.images.filter(image => {
    if (pageCounts.get(image.pageIndex)! > 1 || ids.get(image.imageId)! > 1) { fail("DUPLICATE_IMAGE", image.pageIndex, image.imageId); return false; }
    if (missing.has(image.pageIndex)) return false;
    return true;
  });
  if (data.completeness !== "complete" && !failures.length) fail("MISSING_PAGE");
  return { images, failures, expectedPages };
}

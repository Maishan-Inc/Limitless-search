import { readerChapters } from "./reader-core";
import { chapterKey, type ChapterCatalog, type ChapterIdentity, type MangaChapter } from "./types";

export const CHAPTER_RANGE_SIZE = 100;
export interface DisplayChapterSection {
  kind: MangaChapter["kind"];
  chapters: MangaChapter[];
}
export interface ChapterRange {
  index: number;
  from: number;
  to: number;
  chapters: readonly MangaChapter[];
}

/** Only a chapter/volume prefix counts; numbers in a synopsis or subtitle do not. */
export function displayChapterNumber(chapter: MangaChapter): number | undefined {
  const title = chapter.title.normalize("NFKC").trim();
  const value = title.match(/^(?:第\s*|(?:chapter|ch\.?|vol(?:ume)?\.?|episode|chapitre|глава|том|#)\s*)?(\d+(?:\.\d+)?)(?=\s|[话話回章卷集期部]|$|[-–_:：])/iu)?.[1];
  const number = value === undefined ? undefined : Number(value);
  return number !== undefined && Number.isSafeInteger(Math.floor(number)) ? number : undefined;
}

function displayKind(chapter: MangaChapter): MangaChapter["kind"] {
  if (/^(?:番外|特典|特别篇|特別篇|附录|附錄|公告|贺图|賀圖|插画|插畫|漫步|外传|外傳|extra|bonus|special)/iu.test(chapter.title.trim())) return "extra";
  if (chapter.kind === "unknown" && displayChapterNumber(chapter) !== undefined) return "main";
  return chapter.kind;
}

/** Merge DOM/"load more" fragments for display without changing any source identity or order field. */
export function displayChapterSections(catalog: ChapterCatalog): DisplayChapterSection[] {
  const source = readerChapters(catalog);
  return (["main", "volume", "extra", "unknown"] as const).flatMap(kind => {
    const chapters = source.filter(chapter => displayKind(chapter) === kind);
    if (!chapters.length) return [];
    chapters.sort((a, b) => {
      const left = displayChapterNumber(a), right = displayChapterNumber(b);
      if (left !== undefined && right !== undefined) return left - right || a.sourceOrder - b.sourceOrder;
      if (left !== undefined || right !== undefined) return left !== undefined ? -1 : 1;
      return a.sourceOrder - b.sourceOrder;
    });
    return [{ kind, chapters }];
  });
}

export function navigationChapters(catalog: ChapterCatalog): MangaChapter[] {
  return displayChapterSections(catalog).flatMap(section => section.chapters);
}

export function chapterRanges(chapters: readonly MangaChapter[]): ChapterRange[] {
  const numbered = chapters.filter(chapter => displayChapterNumber(chapter) !== undefined);
  // A decimal chapter such as 66.5 belongs with chapter 66; it must not push
  // chapter 100 into the 101–200 group. Unnumbered catalogs use list positions.
  if (!numbered.length) return Array.from({ length: Math.ceil(chapters.length / CHAPTER_RANGE_SIZE) }, (_, index) => ({
    index, from: index * CHAPTER_RANGE_SIZE + 1, to: (index + 1) * CHAPTER_RANGE_SIZE,
    chapters: chapters.slice(index * CHAPTER_RANGE_SIZE, (index + 1) * CHAPTER_RANGE_SIZE),
  }));
  const groups = new Map<number, MangaChapter[]>();
  const unnumbered: MangaChapter[] = [];
  for (const chapter of chapters) {
    const number = displayChapterNumber(chapter);
    if (number === undefined) { unnumbered.push(chapter); continue; }
    const bucket = Math.floor((Math.max(1, Math.floor(number)) - 1) / CHAPTER_RANGE_SIZE);
    const group = groups.get(bucket) ?? [];
    group.push(chapter); groups.set(bucket, group);
  }
  const buckets = [...groups.keys()].sort((a, b) => a - b);
  groups.get(buckets[buckets.length - 1])!.push(...unnumbered);
  return buckets.map((bucket, index) => ({ index, from: bucket * CHAPTER_RANGE_SIZE + 1, to: (bucket + 1) * CHAPTER_RANGE_SIZE, chapters: groups.get(bucket)! }));
}

export function chapterRangeIndex(chapters: readonly MangaChapter[], identity: ChapterIdentity): number {
  const range = chapterRanges(chapters).find(range => range.chapters.some(chapter => chapterKey(chapter) === chapterKey(identity)));
  return range?.index ?? 0;
}

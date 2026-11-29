import test from "node:test";
import assert from "node:assert/strict";
import { chapterRangeIndex, chapterRanges, displayChapterNumber, displayChapterSections, navigationChapters } from "../../src/lib/manga/chapter-navigation";
import { catalogCoverage, compareCatalogCoverage } from "../../src/lib/manga/catalog-coverage";
import { readerChapters, chapterNeighbours } from "../../src/lib/manga/reader-core";
import { chapterKey, type ChapterCatalog, type MangaChapter } from "../../src/lib/manga/types";

const identity = { providerId: "dumanwu" as const, itemId: "/DjhyRhq/" };
const chapter = (sourceOrder: number, title: string, kind: MangaChapter["kind"] = "main"): MangaChapter => ({
  ...identity, chapterId: `${identity.itemId}${sourceOrder}.html`, sourceUrl: `https://www.dumanwu.com${identity.itemId}${sourceOrder}.html`,
  sourceOrder, title, kind, sectionId: sourceOrder < 3 ? "preview" : "loaded-more", access: "unknown",
});
const catalog = (chapters: readonly MangaChapter[]): ChapterCatalog => ({
  ...identity, sections: [
    { sectionId: "preview", title: "章节列表", kind: "unknown", chapters: chapters.filter(chapter => chapter.sectionId === "preview") },
    { sectionId: "loaded-more", title: "更多章节", kind: "unknown", chapters: chapters.filter(chapter => chapter.sectionId === "loaded-more") },
  ], completeness: "complete", pagination: { current: { kind: "page", page: 1 }, next: null, hasMore: false },
});

test("descending preview and load-more fragments merge into ascending reading order without changing original data", () => {
  const chapters = [chapter(0, "第133话"), chapter(1, "132 黄金的忧郁"), chapter(2, "第131话"), chapter(3, "第100话"), chapter(4, "002 2"), chapter(5, "001 1"), chapter(6, "公告 出版社声明", "unknown"), chapter(7, "附录", "extra")];
  chapters.forEach(Object.freeze);
  const data = catalog(chapters), before = JSON.stringify(data);
  const displayed = navigationChapters(data);
  assert.deepEqual(displayed.map(chapter => chapter.title), ["001 1", "002 2", "第100话", "第131话", "132 黄金的忧郁", "第133话", "公告 出版社声明", "附录"]);
  assert.deepEqual(readerChapters(data).map(chapter => chapter.sourceOrder), chapters.map(chapter => chapter.sourceOrder));
  assert.equal(JSON.stringify(data), before);
  for (const original of chapters) assert.strictEqual(displayed.find(item => chapterKey(item) === chapterKey(original)), original);
  assert.equal(chapterNeighbours(displayed, chapters[4], true).next?.chapterId, chapters[3].chapterId);
});

test("natural chapter numbers retain decimal parts and duplicate titles with different identities", () => {
  const chapters = [chapter(0, "第10话"), chapter(1, "第2话"), chapter(2, "第2.5话"), chapter(3, "第2话"), chapter(4, "第3话")];
  assert.deepEqual(navigationChapters(catalog(chapters)).map(chapter => chapter.sourceOrder), [1, 3, 2, 4, 0]);
  for (const [title, number] of [["第12话 西方动乱 3", 12], ["101 和解和协议2.5", 101], ["001 1", 1], ["Chapter 12.5", 12.5], ["第３卷", 3]] as const) assert.equal(displayChapterNumber(chapter(0, title)), number);
  for (const title of ["公告 2026年更新", "漫步11话", "番外 2", "黄金的忧郁 131"]) assert.equal(displayChapterNumber({ ...chapter(0, title), number: "999" }), undefined);
});

test("volumes, extras and unnumbered titles remain separate from the main story", () => {
  const chapters = [chapter(0, "第13卷", "volume"), chapter(1, "第1卷", "volume"), chapter(2, "漫步11话", "main"), chapter(3, "第2话"), chapter(4, "第1话"), chapter(5, "后记", "unknown")];
  const sections = displayChapterSections(catalog(chapters));
  assert.deepEqual(sections.map(section => [section.kind, section.chapters.map(chapter => chapter.title)]), [["main", ["第1话", "第2话"]], ["volume", ["第1卷", "第13卷"]], ["extra", ["漫步11话"]], ["unknown", ["后记"]]]);
});

test("hundred-chapter ranges locate an original chapter across boundaries", () => {
  const source = Array.from({ length: 257 }, (_, index) => chapter(index, `第${257 - index}话`));
  const ordered = navigationChapters(catalog(source)), ranges = chapterRanges(ordered);
  assert.deepEqual(ranges.map(range => [range.from, range.to, range.chapters.length]), [[1, 100, 100], [101, 200, 100], [201, 300, 57]]);
  assert.deepEqual(ranges.flatMap(range => range.chapters), ordered);
  assert.equal(chapterRangeIndex(ordered, ordered[99]), 0);
  assert.equal(chapterRangeIndex(ordered, ordered[100]), 1);
  assert.equal(chapterRangeIndex(ordered, ordered[200]), 2);
  assert.equal(chapterRangeIndex(ordered, { ...ordered[0], chapterId: "/missing/" }), 0);
  assert.deepEqual(chapterRanges([]), []);
  const matching = ordered.filter(chapter => chapter.title.includes("257"));
  assert.equal(chapterRanges(matching)[0].chapters[0].title, "第257话");
});

test("decimal and duplicate chapters do not shift chapter 100 into the 101–200 group", () => {
  const source = Array.from({ length: 133 }, (_, index) => chapter(index, `第${133 - index}话`));
  source.push(chapter(133, "66.5 弥留之际的四叶草"), chapter(134, "附录", "extra"));
  const ordered = navigationChapters(catalog(source)), ranges = chapterRanges(ordered);
  assert.equal(ranges[0].chapters.length, 101);
  assert.equal(ranges[0].chapters.at(-1)?.title, "第100话");
  assert.equal(ranges[1].chapters[0].title, "第101话");
  assert.equal(chapterRangeIndex(ordered, source.find(chapter => chapter.title === "第100话")!), 0);
  assert.equal(chapterRangeIndex(ordered, source.find(chapter => chapter.title === "第101话")!), 1);
  const fallback = chapterRanges(Array.from({ length: 205 }, (_, index) => chapter(index, "特别章节", "extra")));
  assert.deepEqual(fallback.map(range => range.chapters.length), [100, 100, 5]);
});

test("display sorting still rejects foreign and duplicate original chapter identities", () => {
  const original = chapter(0, "第1话");
  assert.throws(() => navigationChapters(catalog([{ ...original, providerId: "dm5" }])));
  assert.throws(() => navigationChapters(catalog([original, original])));
  assert.throws(() => navigationChapters(catalog([{ ...original, sourceOrder: -1 }])));
});

test("route coverage compares confirmed whole episodes across catalogs independently of their row counts", () => {
  const sparse = catalogCoverage(catalog([
    chapter(0, "第1话"), chapter(1, "第3话"), chapter(2, "第3话"), chapter(3, "第2.5话"),
    chapter(4, "第2话 试看版"), chapter(5, "第1卷", "volume"), chapter(6, "番外 2"), chapter(7, "其他标题"),
  ]));
  assert.deepEqual(sparse, { episodes: 2, continuous: 1, volumes: 1, total: 8, complete: true });
  const gapless = catalogCoverage(catalog([chapter(0, "第1话"), chapter(1, "第2话")]));
  const volumes = catalogCoverage(catalog([chapter(0, "第1卷", "volume")]));
  assert.ok(compareCatalogCoverage(gapless, sparse) < 0);
  assert.ok(compareCatalogCoverage(sparse, volumes) < 0);
  assert.ok(compareCatalogCoverage(volumes, undefined) < 0);
  assert.equal(compareCatalogCoverage(sparse, { ...sparse }), 0);
});

import { chapterKey, type ChapterCatalog } from "./types";

/** Append in source order; only identical original chapter identities are deduplicated. */
export function appendCatalog(previous: ChapterCatalog | undefined, next: ChapterCatalog): ChapterCatalog {
  if (!previous) return next;
  if (previous.providerId !== next.providerId || previous.itemId !== next.itemId) throw new Error("Catalog identity mismatch");
  const sections = previous.sections.map(s => ({ ...s, chapters: [...s.chapters] }));
  const seen = new Set(sections.flatMap(s => s.chapters.map(chapterKey)));
  for (const section of next.sections) {
    let target = sections.find(s => s.sectionId === section.sectionId);
    if (!target) { target = { ...section, chapters: [] }; sections.push(target); }
    for (const chapter of section.chapters) if (!seen.has(chapterKey(chapter))) { target.chapters.push(chapter); seen.add(chapterKey(chapter)); }
  }
  return { ...next, sections };
}

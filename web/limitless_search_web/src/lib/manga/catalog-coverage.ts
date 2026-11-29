import { displayChapterNumber, displayChapterSections } from "./chapter-navigation";
import type { ChapterCatalog } from "./types";

export function catalogCoverage(catalog: ChapterCatalog) {
  const episodes = new Set<number>(), volumes = new Set<string>();
  let total = 0;
  for (const section of displayChapterSections(catalog)) {
    for (const chapter of section.chapters) {
      total++;
      const number = displayChapterNumber(chapter);
      if (section.kind === "volume") volumes.add(String(number ?? chapter.title.trim()));
      if (section.kind === "main" && number !== undefined && Number.isSafeInteger(number) && number > 0
        && !/(?:番外|特[別别]篇|附[錄录]|試[看閱]|试[看阅]|preview|bonus|extra)/iu.test(chapter.title)) episodes.add(number);
    }
  }
  let continuous = 0;
  while (episodes.has(continuous + 1)) continuous++;
  return { episodes: episodes.size, continuous, volumes: volumes.size, total, complete: catalog.completeness === "complete" };
}
export type CatalogCoverage = ReturnType<typeof catalogCoverage>;

export function compareCatalogCoverage(left?: CatalogCoverage, right?: CatalogCoverage) {
  if (!left || !right) return Number(!!right) - Number(!!left);
  return right.episodes - left.episodes || right.continuous - left.continuous
    || right.volumes - left.volumes || Number(right.complete) - Number(left.complete);
}

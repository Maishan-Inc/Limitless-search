"use client";

import { useLanguage } from "@/lib/i18n";
import { mangaNavigationCopy } from "@/lib/manga-navigation-i18n";
import { mangaNumber } from "@/lib/manga/format";
import type { ChapterRange } from "@/lib/manga/chapter-navigation";

export function ChapterRangeTabs({ ranges, active, select, reverse = false }: { ranges: readonly Pick<ChapterRange, "index" | "from" | "to">[]; active: number; select: (index: number) => void; reverse?: boolean }) {
  const { language } = useLanguage();
  return <nav className="manga-chapter-ranges" aria-label={mangaNavigationCopy[language].ranges}>
    {(reverse ? [...ranges].reverse() : ranges).map(range => <button key={range.index} type="button" className="manga-chapter-range" aria-current={active === range.index ? "true" : undefined} data-range-index={range.index} onClick={() => select(range.index)}>{mangaNumber(range.from, language)}–{mangaNumber(range.to, language)}</button>)}
  </nav>;
}

"use client";
import { Select } from "@/components/ui/select";
import Link from "next/link";
import { useLanguage } from "@/lib/i18n";
import { mangaNumber } from "@/lib/manga/format";
import { mangaLatestChapterBadge } from "@/lib/manga/card-display";
import { mangaUnifiedCopy } from "@/lib/manga-unified-i18n";
import { mangaResultsCopy } from "@/lib/manga-results-i18n";
import { mangaDetailHref } from "@/lib/manga/routes";
import { mangaWorkContext, rememberMangaWork, type MangaWork, type MangaWorkSort } from "@/lib/manga/unified-work";
import { cardElementId, rememberBrowse, searchBrowseKey } from "@/lib/manga/browse-position";
import { MangaCover } from "./shared";

export function MangaResultControls({ count, sort, change }: { count: number; sort: MangaWorkSort; change: (sort: MangaWorkSort) => void }) {
  const { language } = useLanguage(), copy = mangaUnifiedCopy[language], existing = mangaResultsCopy[language];
  return <div className="manga-unified-controls">
    <p role="status" aria-live="polite" data-result-work-count={count}>{copy.results.replace("{n}", mangaNumber(count, language))}</p>
    <label><span className="sr-only">{existing.sort}</span><Select aria-label={existing.sort} value={sort} onValueChange={value => change(value as MangaWorkSort)}>
      <option value="relevance">{copy.relevance}</option><option value="title">{existing.titleOrder}</option><option value="updated">{existing.updatedOrder}</option>
    </Select></label>
  </div>;
}

export function MangaUnifiedResults({ works, base, context }: { works: readonly MangaWork[]; base: string; context: string }) {
  const { language } = useLanguage();
  return <div className="manga-results-grid manga-unified-results" data-result-view="unified">{works.map((work, i) => <Link
    key={work.key} id={cardElementId(work.primary)} className="manga-card manga-work-card search-result-card" style={{ animationDelay: `${Math.min(i, 6) * 32}ms` }} prefetch={false}
    href={mangaDetailHref(base, work.primary, mangaWorkContext(work, context))}
    onClick={() => { rememberMangaWork(work); rememberBrowse(searchBrowseKey(base, context), work.primary); }}
    data-item-id={work.primary.itemId} data-work-key={work.key} data-line-count={work.items.length}
  >
    <MangaCover item={{ title: work.title, coverUrl: work.coverUrl }} badge={mangaLatestChapterBadge(work.items, language)} />
    <div className="manga-card-copy"><h3 title={work.title}>{work.title}</h3></div>
  </Link>)}</div>;
}

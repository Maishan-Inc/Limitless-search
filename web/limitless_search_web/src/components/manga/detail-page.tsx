"use client";
import { Select } from "@/components/ui/select";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, BookOpen } from "lucide-react";
import { mangaHomeHref } from "@/lib/home-search";
import { createMangaSearchId } from "@/lib/manga/search-id";
import { useLanguage } from "@/lib/i18n";
import { mangaCopy } from "@/lib/manga-i18n";
import { mangaReaderCopy } from "@/lib/manga-reader-i18n";
import { mangaLibraryCopy } from "@/lib/manga-library-i18n";
import { mangaNavigationCopy } from "@/lib/manga-navigation-i18n";
import { mangaUnifiedCopy } from "@/lib/manga-unified-i18n";
import { useMangaLocalData } from "./local-data";
import { MangaFavoriteButton } from "./favorite-button";
import { MangaDownloadTrigger } from "./download/provider";
import { browsePosition, detailBrowseKey, rememberBrowse } from "@/lib/manga/browse-position";
import { mangaBrowserRuntime, mangaOperation } from "@/lib/manga/browser-runtime";
import { compareCatalogCoverage } from "@/lib/manga/catalog-coverage";
import { useLineCatalogs } from "./use-line-catalogs";
import { chapterRangeIndex, chapterRanges, displayChapterSections } from "@/lib/manga/chapter-navigation";
import { isMangaGatewayError, MangaRequestError, normalizeError } from "@/lib/manga/errors";
import { encodeItemId, mangaBookshelfHref, mangaDetailHref, mangaReaderHref, parseSearchContext, searchContextParams } from "@/lib/manga/routes";
import { preserveMangaSearchDisplay } from "@/lib/manga/search-display";
import { sourceSupportsOperation } from "@/lib/manga/sources";
import { chapterKey, type ChapterIdentity, type ItemIdentity, type MangaError, type MangaItem } from "@/lib/manga/types";
import { mangaCountText } from "@/lib/manga-count-i18n";
import { mangaLineName } from "@/lib/manga/line-name";
import { mangaWorkSnapshot, parseMangaWorkMembers, rememberMangaWork, unifiedMangaWorks, type MangaWorkMember } from "@/lib/manga/unified-work";
import { displayMemberKey, prepareMangaSearchResults } from "@/lib/manga/search-view";
import { useMangaSourceSettings } from "./source-settings";
import { MangaCover, MangaLoading, MangaFailure, MangaVerificationNotice } from "./shared";
import { ReaderDialog } from "./reader/reader-dialog";
import { ChapterRangeTabs } from "./chapter-ranges";

export function MangaDetailPage({ base, identity }: { base: string; identity: ItemIdentity | null }) {
  const { language } = useLanguage(), ui = mangaCopy[language], copy = mangaUnifiedCopy[language], local = mangaLibraryCopy[language];
  const sourceSettings = useMangaSourceSettings(), params = useSearchParams(), router = useRouter();
  const originalSourceId = params.get("sid") ?? undefined;
  const context = parseSearchContext(new URLSearchParams(params.toString()));
  const fromShelf = params.get("from") === "bookshelf";
  const back = fromShelf ? mangaBookshelfHref(base, language) : mangaHomeHref(preserveMangaSearchDisplay(searchContextParams({ ...context, pages: {} }, language), new URLSearchParams(params.toString())));
  const providerId = identity?.providerId, itemId = identity?.itemId;
  const workParam = params.get("work"), titleHint = params.get("wt") ?? "";
  const originalMembers = useMemo(() => {
    const parsed = parseMangaWorkMembers(workParam);
    return parsed.some(member => member.providerId === providerId && member.itemId === itemId) ? parsed : providerId && itemId ? [{ providerId, itemId, ...(originalSourceId ? { sourceId: originalSourceId } : {}), contentLanguage: context.contentLanguage }] : [];
  }, [workParam, providerId, itemId, originalSourceId, context.contentLanguage]);
  const [discovered, setDiscovered] = useState<readonly MangaWorkMember[]>([]);
  const members = discovered.length ? discovered : originalMembers;
  const candidates = members.filter(member => member.providerId === providerId && member.itemId === itemId);
  const selected = candidates.find(member => member.sourceId === originalSourceId) ?? candidates[0];
  const sourceEnabled = !!sourceSettings.sources.find(source => source.id === providerId)?.enabled;
  const readable = !!providerId && sourceSupportsOperation(providerId, "catalog");
  const [item, setItem] = useState<MangaItem>();
  const lines = sourceSettings.sources.filter(source => source.enabled).flatMap(source => members.filter(member => member.providerId === source.id));
  const readableLines = lines.filter(line => sourceSupportsOperation(line.providerId, "catalog"));
  const catalogs = useLineCatalogs(readableLines, selected, sourceSettings.global.revision);
  const current = selected && sourceEnabled ? catalogs[displayMemberKey(selected)] : undefined;
  const catalog = current?.catalog, catalogError = current?.error;
  const catalogLoading = readable && sourceEnabled && !current?.done;
  const ranked = [...lines].sort((a, b) => compareCatalogCoverage(catalogs[displayMemberKey(a)]?.coverage, catalogs[displayMemberKey(b)]?.coverage));
  const interacted = useRef(false);
  const lineHref = (member: MangaWorkMember) => {
    const query = new URLSearchParams(params.toString());
    for (const key of ["autoLine", "sid", "cf", "cr", "cv", "focus", "resume"]) query.delete(key);
    query.set("work", encodeItemId(JSON.stringify(members)));
    query.set("wt", titleHint || item?.title || ui.detail);
    return mangaDetailHref(base, member, query.toString());
  };
  const best = ranked[0];
  const bestHref = params.get("autoLine") === "1" && best && selected && displayMemberKey(best) !== displayMemberKey(selected)
    && catalogs[displayMemberKey(best)]?.coverage?.total && readableLines.every(line => catalogs[displayMemberKey(line)]?.done)
    ? lineHref(best) : undefined;
  useEffect(() => {
    if (bestHref && !interacted.current) router.replace(bestHref, { scroll: false });
  }, [bestHref, router]);
  const [detailError, setDetailError] = useState<MangaError>();
  const gatewayError = [detailError, catalogError].find(isMangaGatewayError);
  const showFailure = !!sourceSettings.challengeStatus || !!gatewayError;
  const [detailLoading, setDetailLoading] = useState(false);
  const [filter, setFilter] = useState(params.get("cf") ?? ""), [reverse, setReverse] = useState(params.get("cr") === "1");
  const [range, setRange] = useState<number>();
  const [showSummary, setShowSummary] = useState(false);
  const { progress } = useMangaLocalData();
  const progressSourceId = originalSourceId ?? item?.sourceId;
  const savedChapter = progress.find(record => record.providerId === providerId && record.itemId === itemId && record.sourceId === progressSourceId);
  const detailAbort = useRef<AbortController | null>(null);
  const selectedKey = JSON.stringify(selected ?? null);
  const orderedSections = useMemo(() => catalog ? displayChapterSections(catalog) : [], [catalog]);
  const chapters = orderedSections.flatMap(section => section.chapters);
  const matching = chapters.filter(chapter => !filter.trim() || chapter.title.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()));
  const ranges = chapterRanges(matching);
  const focusChapter = params.get("focus");
  const activeRange = Math.min(range ?? (focusChapter && identity ? chapterRangeIndex(matching, { ...identity, chapterId: focusChapter }) : reverse ? ranges.length - 1 : 0), Math.max(0, ranges.length - 1));
  const shown = new Set(ranges[activeRange]?.chapters.map(chapterKey));
  const restoredFocus = useRef<string | undefined>(undefined);

  const loadDetail = useCallback(async () => {
    if (!providerId || !itemId) return;
    detailAbort.current?.abort();
    const controller = new AbortController(); detailAbort.current = controller;
    setDetailLoading(true); setDetailError(undefined);
    const member = JSON.parse(selectedKey) as MangaWorkMember | undefined;
    const known = mangaWorkSnapshot(member ?? { providerId, itemId });
    if (known) setItem(known);
    try {
      const runtime = mangaBrowserRuntime(), adapter = runtime.adapters.find(source => source.providerId === providerId);
      if (adapter) {
        const data = await mangaOperation(providerId, "detail", controller.signal, signal => adapter.detail(member ?? { providerId, itemId }, { signal }));
        if (!controller.signal.aborted) setItem(data);
      } else if (!known) {
        const result = await runtime.client.searchSource(providerId, { keyword: titleHint || context.keyword || itemId, contentLanguage: context.contentLanguage, pagination: { kind: "page", page: 1 } }, controller.signal);
        const data = result.data?.items.find(candidate => candidate.itemId === itemId);
        if (!data) throw new MangaRequestError(providerId, "detail", result.error?.code ?? "UNAVAILABLE");
        if (!controller.signal.aborted) setItem(data);
      }
    } catch (error) { if (!controller.signal.aborted) setDetailError(normalizeError(error, providerId, "detail")); }
    finally { if (!controller.signal.aborted) setDetailLoading(false); }
  }, [providerId, itemId, selectedKey, titleHint, context.keyword, context.contentLanguage]);
  useEffect(() => {
    void loadDetail();
    return () => detailAbort.current?.abort();
  }, [loadDetail]);

  // A direct link or a saved shelf entry can discover other routes for the same title.
  useEffect(() => {
    if (!item || originalMembers.length > 1 || discovered.length > 1 || !sourceSettings.loaded) return;
    const runtime = mangaBrowserRuntime(), session = runtime.client.createSession();
    const others = sourceSettings.sources.filter(source => source.enabled && source.id !== item.providerId && source.contentLanguages.includes(item.contentLanguage ?? "zh")).map(source => source.id);
    if (!others.length) return;
    const handle = session.search(others, { keyword: item.title, contentLanguage: item.contentLanguage ?? "zh", pagination: { kind: "page", page: 1 }, searchId: createMangaSearchId() });
    void handle.done.then(result => {
      if (!session.isCurrent(handle.sequence)) return;
      const entries = prepareMangaSearchResults({ ...result.sources, [item.providerId]: { providerId: item.providerId, state: "success", data: { providerId: item.providerId, contentLanguage: item.contentLanguage ?? "zh", items: [item], pagination: { current: { kind: "page", page: 1 }, next: null, hasMore: false }, match: "source_search" }, fromCache: false } });
      const work = unifiedMangaWorks(entries, item.title).find(work => work.items.some(member => member.providerId === item.providerId && member.itemId === item.itemId));
      if (work && work.items.length > 1) { rememberMangaWork(work); setDiscovered(work.items.map(({ providerId, itemId, sourceId, contentLanguage }) => ({ providerId, itemId, sourceId, contentLanguage }))); }
    });
    return () => session.cancel();
  }, [item, originalMembers.length, discovered.length, sourceSettings.loaded, sourceSettings.sources]);

  useEffect(() => {
    if (!catalog || !focusChapter || !identity || detailLoading || restoredFocus.current === focusChapter) return;
    const chapter = catalog.sections.flatMap(section => section.chapters).find(chapter => chapter.chapterId === focusChapter);
    if (chapter && filter.trim() && !chapter.title.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase())) {
      setFilter(""); setRange(undefined); return;
    }
    const timer = setTimeout(() => {
      const saved = browsePosition(detailBrowseKey(identity));
      const target = document.getElementById(`chapter-${encodeItemId(focusChapter)}`) ?? (saved?.chapterId ? document.getElementById(`chapter-${encodeItemId(saved.chapterId)}`) : null);
      if (target) { target.scrollIntoView({ block: "center" }); restoredFocus.current = focusChapter; }
    }, 50);
    return () => clearTimeout(timer);
  }, [catalog, focusChapter, identity, detailLoading, activeRange, filter]);

  if (!identity) return <><Link className="manga-back" href={back}><ArrowLeft aria-hidden="true" size={18} />{ui.back}</Link><h1>{ui.detail}</h1><p role="status">{copy.unavailable}</p></>;
  const sections = orderedSections.map(section => ({ ...section, chapters: (reverse ? [...section.chapters].reverse() : section.chapters).filter(chapter => shown.has(chapterKey(chapter))) }));
  const count = catalog?.sections.reduce((total, section) => total + section.chapters.length, 0) ?? 0;
  const title = titleHint || item?.title || ui.detail;
  const readerHref = (chapter: ChapterIdentity, resume = false) => {
    const query = new URLSearchParams(params.toString());
    query.set("work", encodeItemId(JSON.stringify(members))); query.set("wt", title);
    query.set("cf", filter); query.set("cr", reverse ? "1" : "0"); query.delete("autoLine"); query.delete("cv"); query.delete("focus"); query.delete("resume");
    if (resume) query.set("resume", "1");
    return mangaReaderHref(base, { ...chapter, ...(progressSourceId ? { sourceId: progressSourceId } : {}) }, query.toString());
  };
  const selectLine = (key: string) => {
    const member = lines.find(line => displayMemberKey(line) === key);
    if (member) router.push(lineHref(member), { scroll: false });
  };
  const firstChapter = chapters[0];
  const resumable = savedChapter && chapters.find(chapter => chapterKey(chapter) === chapterKey(savedChapter));
  const coverUrl = item?.coverUrl ?? members.map(member => mangaWorkSnapshot(member)?.coverUrl).find(Boolean);

  return <div className="manga-detail-page" onPointerDownCapture={() => { interacted.current = true; }} onKeyDownCapture={() => { interacted.current = true; }}>
    {detailLoading && !item && <MangaLoading shape="detail" label={ui.detail + " · " + ui.loading} />}
    {sourceSettings.challengeStatus ? <MangaVerificationNotice /> : gatewayError && <MangaFailure error={gatewayError} />}
    {!showFailure && detailError && !item && <p role="status" className="manga-muted">{copy.unavailable}</p>}
    {item && <article className="manga-detail" data-item-id={item.itemId}>
      <div className="manga-detail-mobile-heading"><h1>{title}</h1><span className="manga-detail-type">{ui.manga}</span></div>
      <MangaCover item={{ ...item, title, coverUrl }} /><div className="manga-detail-copy">
        <div className="manga-detail-title-row"><h1>{title}</h1><span className="manga-detail-type">{ui.manga}</span></div>
        {item.summary ? <button type="button" className="manga-detail-description" aria-label={ui.summary} aria-haspopup="dialog" title={ui.summary} onClick={() => setShowSummary(true)}>{item.summary}</button> : <p className="manga-detail-description">{ui.summary + " " + ui.unknown}</p>}
        <dl className="manga-detail-meta">
          <div className="manga-detail-author"><dt>{ui.authors}</dt><dd>{item.authors?.join(" / ") || ui.unknown}</dd></div>
          <div><dt>{copy.status}</dt><dd>{ui[item.publication ?? "unknown"]}</dd></div>
          <div><dt>{ui.catalog}</dt><dd>{catalog ? mangaCountText("chapters", count, language) : ui.unknown}</dd></div>
          {item.latestChapterTitle && <div className="manga-detail-latest"><dt>{ui.latest}</dt><dd>{item.latestChapterTitle}</dd></div>}
        </dl>
        <div className="manga-detail-actions">{firstChapter && sourceEnabled && <Link className="manga-button manga-primary" scroll={false} href={readerHref(firstChapter)}><BookOpen size={16} aria-hidden="true" />{ui.reader}</Link>}{resumable && sourceEnabled && <Link className="manga-button" scroll={false} href={readerHref(resumable, true)}>{mangaReaderCopy[language].resume}</Link>}{readable && <MangaFavoriteButton item={{ ...item, sourceId: originalSourceId ?? item.sourceId }} />}{!readable && sourceEnabled && <a className="manga-button manga-primary" href={item.sourceUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{copy.openReader}</a>}{readable && <MangaDownloadTrigger base={base} item={{ ...item, sourceId: originalSourceId ?? item.sourceId }} catalog={catalog} />}</div>
        {savedChapter && catalog?.completeness === "complete" && !resumable && <p role="status" className="manga-muted">{local.chapterMissing}</p>}
      </div>
    </article>}
    <section className="manga-catalog" aria-labelledby="manga-catalog-heading" aria-busy={catalogLoading}>
      <div className="manga-section-heading manga-line-heading"><h2 id="manga-catalog-heading">{ui.catalog}</h2>{catalog && <span className="manga-muted">{mangaCountText("chapters", count, language)}</span>}
        {!!lines.length && <label className="manga-line-selector"><span className="sr-only">{copy.lines}</span><Select aria-label={copy.lines} value={selected ? displayMemberKey(selected) : ""} onValueChange={value => selectLine(value)}>{ranked.map(member => {
          const duplicates = lines.filter(line => line.providerId === member.providerId);
          const name = mangaLineName(member.providerId, sourceSettings.global.sources, language);
          const lineName = duplicates.length > 1 ? `${name} · ${duplicates.indexOf(member) + 1}` : name;
          const result = catalogs[displayMemberKey(member)], coverage = result?.coverage;
          const countLabel = coverage ? coverage.episodes ? copy.numberedEpisodes.replace("{n}", String(coverage.episodes))
            : coverage.volumes ? copy.volumeCount.replace("{n}", String(coverage.volumes)) : mangaCountText("chapters", coverage.total, language)
            : result?.error ? ui.unknown : "";
          const label = [lineName, countLabel, coverage && !coverage.complete ? copy.partial : ""].filter(Boolean).join(" · ");
          return <option key={displayMemberKey(member)} value={displayMemberKey(member)}>{label}</option>;
        })}</Select></label>}
      </div>
      {catalogLoading && <MangaLoading shape="catalog" label={ui.catalog + " · " + ui.loading} />}
      {readable && sourceSettings.loaded && !showFailure && !catalogLoading && !catalogError && !count && <p role="status" className="manga-muted">{copy.emptyCatalog}</p>}
      {!showFailure && catalogError && <p role="status" className="manga-muted">{count ? ui.incomplete : ui.failed}</p>}
      {!!count && <>
        <div className="manga-catalog-tools"><label><span className="sr-only">{ui.chapterSearch}</span><input type="search" value={filter} placeholder={ui.chapterSearch} onChange={event => { setFilter(event.target.value); setRange(0); }} /></label><button type="button" className="manga-button" aria-pressed={reverse} onClick={() => { setReverse(!reverse); setRange(reverse ? 0 : Math.max(0, ranges.length - 1)); }}>{reverse ? ui.reverseOrder : copy.ascending}</button></div>
        <ChapterRangeTabs ranges={ranges} active={activeRange} select={setRange} reverse={reverse} />
        <div className="manga-catalog-range-content" data-active-range={activeRange}>
          {sections.filter(section => section.chapters.length).map(section => <section key={section.kind} className="manga-chapter-section"><h3>{mangaNavigationCopy[language][section.kind]}</h3><ul className="manga-chapter-grid">{section.chapters.map(chapter => <li key={chapterKey(chapter)} id={`chapter-${encodeItemId(chapter.chapterId)}`} data-chapter-id={chapter.chapterId} data-source-order={chapter.sourceOrder}><Link title={chapter.title} aria-disabled={!sourceEnabled} onClickCapture={event => { if (!sourceEnabled) event.preventDefault(); }} scroll={false} href={readerHref(chapter)} aria-current={chapter.chapterId === focusChapter ? "page" : undefined} onClick={() => rememberBrowse(detailBrowseKey(identity), { ...identity, sourceId: originalSourceId }, chapter.chapterId)}>{chapter.title}</Link></li>)}</ul></section>)}
        </div>
        {!sections.some(section => section.chapters.length) && <p className="manga-muted">{ui.emptyCatalog}</p>}
      </>}
    </section>
    <Link className="manga-detail-return manga-back" href={back}><ArrowLeft aria-hidden="true" size={16} />{fromShelf ? local.bookshelf : ui.back}</Link>
    {showSummary && item?.summary && <ReaderDialog title={ui.summary} close={() => setShowSummary(false)} className="manga-summary-dialog"><p className="manga-synopsis">{item.summary}</p></ReaderDialog>}
  </div>;
}

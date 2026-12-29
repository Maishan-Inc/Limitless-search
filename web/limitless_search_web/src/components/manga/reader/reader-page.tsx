"use client";
import { Select } from "@/components/ui/select";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, BookOpen } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { mangaCopy, mangaText } from "@/lib/manga-i18n";
import { mangaReaderCopy } from "@/lib/manga-reader-i18n";
import { mangaLibraryCopy } from "@/lib/manga-library-i18n";
import { mangaNavigationCopy } from "@/lib/manga-navigation-i18n";
import { sameOriginalItem } from "@/lib/manga/library-validation";
import { mangaBrowserRuntime, mangaOperation } from "@/lib/manga/browser-runtime";
import { MangaRequestError, normalizeError } from "@/lib/manga/errors";
import { chapterNeighbours, readerChapters, validateReaderPages, READER_LIMITS } from "@/lib/manga/reader-core";
import { chapterRangeIndex, chapterRanges, displayChapterSections } from "@/lib/manga/chapter-navigation";
import { ReaderTopBar, ReaderBottomBar, useReaderControls } from "./reader-bars";
import { browserPageLoader } from "@/lib/manga/reader-resources";
import { DEFAULT_READER_SETTINGS, checkProgressResume, parseReaderSettings, ProgressWriter, readProgress, restoreProgress, READER_SETTINGS_KEY, type ReaderSettings, type ResumeCheck } from "@/lib/manga/reader-storage";
import { mangaDetailHref, mangaReaderHref, parseMangaRoute } from "@/lib/manga/routes";
import { chapterKey, type ChapterCatalog, type ChapterIdentity, type MangaError, type MangaImage, type MangaItem } from "@/lib/manga/types";
import { MangaFailure, MangaLoading, ReaderSpinner } from "../shared";
import { ChapterBoundary, useReaderSession } from "./chapter-boundary";
import { ReaderCanvas, type ReaderCanvasHandle } from "./reader-canvas";
import { ReaderDialog } from "./reader-dialog";
import { ChapterRangeTabs } from "../chapter-ranges";
import { mangaShowingText } from "@/lib/manga-count-i18n";
import { mangaLineName } from "@/lib/manga/line-name";
import { MangaSourceStatus, useMangaSourceSettings } from "../source-settings";
import { notifyMangaLocalChange, subscribeMangaLocalChanges } from "@/lib/manga/local-events";
import { MangaDownloadTrigger } from "../download/provider";

type MangaReaderProps = { base: string; identity: ChapterIdentity };
export function MangaReaderPage({ base, identity }: MangaReaderProps) {
  const session = useReaderSession();
  const initial = useMemo(() => {
    const route = parseMangaRoute(session.start.slice(base.length + 1).split("/"));
    return route?.kind === "reader" ? route.identity : identity;
  }, [session.start, base, identity]);
  return <MangaReaderSession key={session.key} base={base} identity={initial} replaceChapter={session.replaceChapter} />;
}

function MangaReaderSession({ base, identity: initial, replaceChapter }: MangaReaderProps & { replaceChapter: (href: string) => void }) {
  const [continued, setContinued] = useState<{ identity: ChapterIdentity; offset: number }>();
  const identity = continued?.identity ?? initial;
  const { language } = useLanguage(), ui = mangaCopy[language], copy = mangaReaderCopy[language];
  const local = mangaLibraryCopy[language];
  const navigation = mangaNavigationCopy[language];
  const sourceSettings = useMangaSourceSettings(), sourceEnabled = !!sourceSettings.sources.find(s => s.id === identity.providerId)?.enabled;
  const [suspended, setSuspended] = useState(false);
  const params = useSearchParams(), sourceId = params.get("sid") ?? undefined;
  const [resumeRequested] = useState(() => params.get("resume") === "1");
  const context = new URLSearchParams(params.toString()); context.set("lang", language); context.delete("resume");
  const detailContext = new URLSearchParams(context); detailContext.set("focus", identity.chapterId);
  const detailHref = mangaDetailHref(base, { ...identity, ...(sourceId ? { sourceId } : {}) }, detailContext.toString());
  const [item, setItem] = useState<MangaItem>(), [catalog, setCatalog] = useState<ChapterCatalog>();
  const [images, setImages] = useState<readonly MangaImage[]>(), [error, setError] = useState<MangaError>(), [detailError, setDetailError] = useState<MangaError>();
  const [attempt, setAttempt] = useState(0), [busy, setBusy] = useState(true);
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_READER_SETTINGS), [initialized, setInitialized] = useState(false), [storageFailed, setStorageFailed] = useState(false);
  const [position, setPosition] = useState({ page: 0, read: 0 }), [resume, setResume] = useState({ page: 0, offset: 0 });
  const [resumeProblem, setResumeProblem] = useState<Exclude<ResumeCheck["state"], "valid"> | "chapter_missing">();
  const [dialog, setDialog] = useState<"catalog" | "settings" | null>(null), [filter, setFilter] = useState("");
  const [catalogRange, setCatalogRange] = useState(0);
  const { controls, onTap, onLock, onReadingGesture, surface } = useReaderControls();
  const abort = useRef<AbortController | null>(null), writer = useRef<ProgressWriter | null>(null), canvas = useRef<ReaderCanvasHandle>(null);
  const attempts = useRef(0), leaving = useRef(false);
  const adapter = useMemo(() => typeof window === "undefined" ? undefined : mangaBrowserRuntime().adapters.find(a => a.providerId === identity.providerId), [identity.providerId]);
  const loader = useMemo(() => adapter ? browserPageLoader((image, signal) => mangaOperation(identity.providerId, "imageBytes", signal, inner => adapter.imageBytes(image, { signal: inner }))) : undefined, [adapter, identity.providerId]);
  const orderedSections = useMemo(() => catalog ? displayChapterSections(catalog) : [], [catalog]);
  const chapters = useMemo(() => orderedSections.flatMap(section => section.chapters), [orderedSections]);
  const neighbours = useMemo(() => chapterNeighbours(chapters, identity, catalog?.completeness === "complete"), [chapters, identity, catalog]);
  const load = useCallback(async (target: ChapterIdentity, resuming = false) => {
    if (!adapter || attempts.current >= 1 + READER_LIMITS.retries) return;
    abort.current?.abort(); writer.current?.flush();
    const controller = new AbortController(); abort.current = controller;
    setSuspended(false); attempts.current++; setAttempt(attempts.current); setBusy(true); setError(undefined); setResumeProblem(undefined); setImages(undefined);
    try {
      if (resuming) {
        const actual = await mangaOperation(target.providerId, "detail", controller.signal, signal => adapter.detail(target, { signal }));
        controller.signal.throwIfAborted();
        if (!sameOriginalItem({ ...target, sourceId }, actual)) { setResumeProblem("identity_changed"); return; }
        setItem(actual);
      }
      const data = await mangaOperation(target.providerId, "catalog", controller.signal, signal => adapter.catalog(target, { kind: "page", page: 1 }, { signal }));
      controller.signal.throwIfAborted();
      if (data.providerId !== target.providerId || data.itemId !== target.itemId) throw new MangaRequestError(target.providerId, "catalog", "PARSE_FAILED");
      const owned = readerChapters(data).find(c => chapterKey(c) === chapterKey(target)); setCatalog(data);
      if (!owned) { if (resuming) { setResumeProblem("chapter_missing"); return; } throw new MangaRequestError(target.providerId, "chapterImages", "INVALID_REQUEST"); }
      const result = await mangaOperation(target.providerId, "chapterImages", controller.signal, signal => adapter.chapterImages(target, { signal }));
      controller.signal.throwIfAborted();
      const pages = validateReaderPages(result, target, owned.expectedPages);
      let saved; try { saved = readProgress(localStorage, target, sourceId); } catch { setStorageFailed(true); }
      const checked = checkProgressResume(saved, target, pages, sourceId);
      if (resuming && checked.state !== "valid") { setResumeProblem(checked.state); return; }
      const restored = restoreProgress(saved, target, pages);
      setResume(restored); setPosition({ page: restored.page, read: restored.page + restored.offset }); setImages(pages);
    } catch (error) { if (!controller.signal.aborted) setError(normalizeError(error, target.providerId, "chapterImages")); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }, [adapter, sourceId]);
  useEffect(() => {
    try {
      setSettings(parseReaderSettings(localStorage.getItem(READER_SETTINGS_KEY)));
      writer.current = new ProgressWriter(localStorage, ok => { if (!ok) setStorageFailed(true); });
    } catch { setStorageFailed(true); }
    attempts.current = 0; leaving.current = false;
    setInitialized(true); void load(initial, resumeRequested);
    const controller = new AbortController();
    if (adapter && !resumeRequested) void mangaOperation(initial.providerId, "detail", controller.signal, signal => adapter.detail(initial, { signal })).then(data => { if (!controller.signal.aborted) setItem(data); }).catch(error => { if (!controller.signal.aborted) setDetailError(normalizeError(error, initial.providerId, "detail")); });
    const flush = () => writer.current?.flushNow(); const hidden = () => { if (document.visibilityState === "hidden") flush(); };
    const cancelNavigation = (event: MouseEvent) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!link || (link.target && link.target !== "_self")) return;
      if (link.dataset.readerPrepared === "true") return;
      const target = new URL(link.href, location.href);
      if (target.origin === location.origin && target.pathname !== location.pathname) { leaving.current = true; flush(); abort.current?.abort(); canvas.current?.stop(); setImages(undefined); setBusy(true); }
    };
    // Capture before Next Link prevents the browser default during client navigation.
    document.addEventListener("click", cancelNavigation, true);
    window.addEventListener("pagehide", flush); document.addEventListener("visibilitychange", hidden);
    return () => { abort.current?.abort(); controller.abort(); writer.current?.dispose(); writer.current = null; document.removeEventListener("click", cancelNavigation, true); window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", hidden); };
  }, [load, adapter, initial, resumeRequested]);
  const onPosition = useCallback((page: number, offset: number, read: number) => {
    if (leaving.current || mangaBrowserRuntime().settings.denied(identity.providerId, "imageBytes")) return;
    const rounded = Math.round(read * 100) / 100;
    setPosition(before => before.page === page && before.read === rounded ? before : { page, read: rounded });
    const image = images?.[page];
    if (image) writer.current?.schedule({ version: 1, ...identity, sourceId, imageId: image.imageId, pageIndex: image.pageIndex, pageCount: images!.length, offset, updatedAt: Date.now() });
  }, [images, identity, sourceId]);
  const updateSettings = (value: ReaderSettings) => {
    setSettings(value); try { localStorage.setItem(READER_SETTINGS_KEY, JSON.stringify(value)); notifyMangaLocalChange(READER_SETTINGS_KEY); } catch { setStorageFailed(true); }
  };
  useEffect(() => {
    if (sourceSettings.loaded && !sourceEnabled) { writer.current?.flushNow(); setSuspended(true); }
  }, [sourceSettings.loaded, sourceEnabled]);
  useEffect(() => subscribeMangaLocalChanges(window, [READER_SETTINGS_KEY], () => { try { setSettings(parseReaderSettings(localStorage.getItem(READER_SETTINGS_KEY))); } catch { setStorageFailed(true); } }), []);
  const recoverSource = () => { attempts.current = 0; void load(identity, !continued && resumeRequested); };
  const canRetry = attempt < 1 + READER_LIMITS.retries;
  const chapterHref = (chapter: ChapterIdentity) => mangaReaderHref(base, { ...chapter, ...(sourceId ? { sourceId } : {}) }, context.toString());
  const [warming, setWarming] = useState<string>();
  const [prepared, setPrepared] = useState<string>();
  const [nextAttempt, setNextAttempt] = useState(0);
  const [upcoming, setUpcoming] = useState<{ id: string; pages?: readonly MangaImage[]; error?: MangaError }>();
  const next = neighbours.next;
  const canPreload = sourceEnabled && !suspended && !!images?.length && !!next;
  const canContinue = canPreload && (settings.mode !== "single" || position.page === images.length - 1);
  const nearEnd = !!images && position.page >= images.length - 4;
  const preloadNext = canPreload && (nearEnd || warming === next.chapterId || upcoming?.id === next.chapterId);
  useEffect(() => {
    if (!adapter || !next || !preloadNext) return;
    const controller = new AbortController();
    void mangaOperation(next.providerId, "chapterImages", controller.signal, signal => adapter.chapterImages(next, { signal }))
      .then(data => {
        const pages = validateReaderPages(data, next, next.expectedPages);
        if (!controller.signal.aborted) setUpcoming({ id: next.chapterId, pages });
      }).catch(error => {
        if (!controller.signal.aborted) setUpcoming({ id: next.chapterId, error: normalizeError(error, next.providerId, "chapterImages") });
      });
    return () => controller.abort();
  }, [adapter, preloadNext, next, nextAttempt]);
  const staged = next && canPreload && upcoming?.id === next.chapterId ? upcoming : undefined;
  const advance = (offset: number) => {
    if (!next || !staged?.pages?.length || leaving.current || mangaBrowserRuntime().settings.denied(next.providerId, "imageBytes")) return;
    writer.current?.flushNow();
    replaceChapter(chapterHref(next));
    setContinued({ identity: next, offset });
    setPosition({ page: 0, read: 0 }); setResume({ page: 0, offset: 0 });
    setImages(staged.pages); setUpcoming(undefined); setPrepared(undefined); setWarming(undefined);
    attempts.current = 1;
  };
  const panes = images?.length ? [{ id: identity.chapterId, pages: images, active: true }] : [];
  if (staged?.pages?.length) panes.push({ id: staged.id, pages: staged.pages, active: false });
  const percent = images?.length ? Math.round(position.read / images.length * 100) : 0;
  const matching = useMemo(() => chapters.filter(c => !filter.trim() || c.title.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase())), [chapters, filter]);
  const ranges = useMemo(() => chapterRanges(matching), [matching]);
  const activeRange = Math.min(catalogRange, Math.max(0, ranges.length - 1));
  const shown = new Set(ranges[activeRange]?.chapters.map(chapterKey));
  return <section className="manga-reader" {...surface} data-controls-visible={controls.visible} data-controls-locked={controls.locked} data-lock-visible={controls.lockVisible} data-provider-id={identity.providerId} data-item-id={identity.itemId} data-source-id={sourceId ?? item?.sourceId} data-chapter-id={identity.chapterId} data-page-count={images?.length} data-resume-status={resumeProblem} data-reader-state={sourceSettings.loaded && !sourceEnabled ? "disabled" : suspended ? "suspended" : busy ? "loading" : error || resumeProblem ? "failed" : images?.length ? "ready" : "empty"} data-width={settings.width} data-background={settings.background}>
    <ReaderTopBar visible={controls.visible} source={mangaLineName(identity.providerId, sourceSettings.global.sources, language)} title={item?.title ?? ui.detail} chapter={neighbours.current?.title ?? ui.reader} label={ui.reader} leading={<>
      <Link className="manga-button" href={detailHref}><ArrowLeft size={16} aria-hidden="true" /><span>{ui.detail}</span></Link>
      <button className="manga-button" onClick={() => { setFilter(""); setCatalogRange(chapterRangeIndex(chapters, identity)); setDialog("catalog"); }} aria-haspopup="dialog"><BookOpen size={16} aria-hidden="true" /><span>{ui.catalog}</span></button>
    </>}>
      {neighbours.next && sourceEnabled && !suspended ? <Link prefetch={false} scroll={false} className="manga-button" href={chapterHref(neighbours.next)} data-reader-prepared={prepared === next?.chapterId && !!staged?.pages?.length}
        onClick={event => {
          if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || prepared !== next?.chapterId || !staged?.pages?.length) return;
          event.preventDefault(); advance(0);
        }}><span>{copy.nextChapter}</span><ArrowRight size={16} aria-hidden="true" /></Link> : <button className="manga-button" disabled><span>{neighbours.last ? copy.lastChapter : copy.nextChapter}</span><ArrowRight size={16} aria-hidden="true" /></button>}
      {item && <MangaDownloadTrigger base={base} item={{ ...item, sourceId: sourceId ?? item.sourceId }} catalog={catalog} current={identity} />}
    </ReaderTopBar>
    {busy && (!sourceSettings.loaded || sourceEnabled) && <ReaderSpinner centered />}
    <div className="manga-reader-notices">
    <MangaSourceStatus id={identity.providerId} />
    {sourceEnabled && suspended && !error && <button className="manga-button" onClick={recoverSource}>{copy.reparse}</button>}
    {catalog && catalog.completeness !== "complete" && <p className="manga-muted">{copy.partialCatalog}</p>}
    {!sourceSettings.challengeStatus && detailError && error?.code !== "CLOUDFLARE_CHALLENGE" && <MangaFailure error={detailError} />}
    {!sourceSettings.challengeStatus && error && <><MangaFailure error={error} retry={canRetry || suspended ? () => suspended ? recoverSource() : void load(identity, !continued && resumeRequested) : undefined} retryAllowed={sourceEnabled && (error.retryable || ["SOURCE_DISABLED", "SOURCE_CONFIG_UNAVAILABLE"].includes(error.code))} />{error.code === "INVALID_REQUEST" && <p>{copy.chapterUnknown}</p>}{!canRetry && <p className="manga-muted">{copy.retryLimit}</p>}</>}
    {resumeProblem && <div role="status" className="manga-error"><p>{resumeProblem === "chapter_missing" ? local.chapterMissing : resumeProblem === "content_changed" ? local.contentChanged : resumeProblem === "missing" ? local.progressMissing : local.identityChanged}</p><Link href={detailHref} className="manga-button">{local.selectChapter}</Link></div>}
    {images && !images.length && <p role="status">{copy.emptyChapter}</p>}
    </div>
    {sourceEnabled && !suspended && initialized && loader && panes.map(pane =>
      <div key={pane.id + ":" + attempt} className="manga-chapter-pane" data-active={pane.active} data-preload-only={!pane.active && !canContinue} inert={!pane.active && !canContinue}>
        <ReaderCanvas ref={pane.active ? canvas : undefined} images={pane.pages} active={pane.active}
          entryOffset={pane.active ? continued?.offset : undefined} onPrepared={setPrepared}
          loader={loader} settings={settings} resume={pane.active ? resume : { page: 0, offset: 0 }}
          onPosition={onPosition} onTap={onTap} onReadingGesture={onReadingGesture}
          reparse={pane.active ? () => void load(identity) : () => { setUpcoming(undefined); setNextAttempt(n => n + 1); }} canReparse={pane.active ? canRetry : true} />
        {pane.active && next && canContinue && <ChapterBoundary key={next.chapterId} ready={prepared === next.chapterId && !dialog}
          onNear={() => setWarming(next.chapterId)} onCross={advance} />}
      </div>)}
    {next && canContinue && warming === next.chapterId && !staged && <ReaderSpinner />}
    {canContinue && staged?.error && <MangaFailure error={staged.error} retry={() => { setUpcoming(undefined); setNextAttempt(n => n + 1); }} />}
    {canContinue && staged?.pages?.length === 0 && <p role="status">{next?.title} · {copy.emptyChapter}</p>}
    {storageFailed && <p role="status" className="manga-error">{copy.storageFailed}</p>}
    <ReaderBottomBar key={identity.chapterId} previewProgress={page => mangaText(copy.progress, { page: page + 1, total: images?.length ?? 0, percent: Math.round(page / (images?.length || 1) * 100) }, language)} controls={controls} onLock={onLock} seekLabel={copy.goPage} percent={percent}
      progress={images?.length ? mangaText(copy.progress, { page: position.page + 1, total: images.length, percent }, language) : ui.reader}
      position={Math.min(position.read, Math.max(0, (images?.length ?? 1) - 1))} max={Math.max(0, (images?.length ?? 1) - 1)} disabled={!sourceEnabled || suspended || !images?.length}
      onSeek={value => canvas.current?.go(value)} onSettings={() => setDialog("settings")} />
    {dialog === "settings" && <ReaderDialog title={copy.settings} close={() => setDialog(null)}><div className="manga-reader-settings">
      {([
        ["mode", [["three", copy.three], ["continuous", copy.continuous], ["single", copy.single]]],
        ["direction", [["ltr", copy.ltr], ["rtl", copy.rtl]]],
        ["width", [["fit", copy.fit], ["comfortable", copy.comfortable], ["wide", copy.wide]]],
        ["background", [["theme", copy.theme], ["paper", copy.paper], ["dark", copy.dark]]],
      ] as const).map(([key, options]) => <label key={key}><span>{copy[key]}</span><Select aria-label={copy[key]} value={settings[key]} onValueChange={value => updateSettings({ ...settings, [key]: value })}>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</Select></label>)}
      <button className="manga-button" onClick={() => updateSettings({ ...DEFAULT_READER_SETTINGS })}>{copy.reset}</button>
    </div></ReaderDialog>}
    {dialog === "catalog" && <ReaderDialog title={ui.catalog} close={() => setDialog(null)}><label className="manga-reader-catalog-search"><span className="sr-only">{ui.chapterSearch}</span><input type="search" placeholder={ui.chapterSearch} value={filter} onChange={event => { setFilter(event.target.value); setCatalogRange(0); }} /></label>
      {!catalog && <MangaLoading />}
      <ChapterRangeTabs ranges={ranges} active={activeRange} select={setCatalogRange} />
      <div className="manga-reader-catalog-range-content" data-active-range={activeRange}>
        {orderedSections.filter(section => section.chapters.some(chapter => shown.has(chapterKey(chapter)))).map(section => <div className="manga-reader-catalog-section" key={section.kind}><h3>{navigation[section.kind]}</h3><ol>{section.chapters.filter(chapter => shown.has(chapterKey(chapter))).map(chapter => <li key={chapterKey(chapter)} data-chapter-id={chapter.chapterId} data-source-order={chapter.sourceOrder}><Link prefetch={false} scroll={false} className="manga-button" aria-disabled={!sourceEnabled} onClickCapture={event => { if (!sourceEnabled) event.preventDefault(); }} aria-current={chapterKey(chapter) === chapterKey(identity) ? "page" : undefined} href={chapterHref(chapter)} onClick={() => setDialog(null)}>{chapter.title}</Link></li>)}</ol></div>)}
      </div>
      <p className="manga-muted">{mangaShowingText(shown.size, matching.length, language)}</p>
    </ReaderDialog>}
  </section>;
}

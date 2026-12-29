"use client";
import { mangaHomeHref } from "@/lib/home-search";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { mangaCopy, mangaText } from "@/lib/manga-i18n";
import { mangaReaderCopy } from "@/lib/manga-reader-i18n";
import { mangaLibraryCopy } from "@/lib/manga-library-i18n";
import { cleanMangaLocalRecords, clearMangaLocalRecords, removeBookshelfItem, LIBRARY_LIMITS, type BookshelfRecord } from "@/lib/manga/library-storage";
import { verifyBookshelfItem, type ShelfVerification } from "@/lib/manga/library-validation";
import { checkProgressResume, localItemKey, type ReadingProgress } from "@/lib/manga/reader-storage";
import { mangaBrowserRuntime, mangaOperation } from "@/lib/manga/browser-runtime";
import { normalizeError } from "@/lib/manga/errors";
import { bookshelfBrowseKey, browsePosition, cardElementId, rememberBrowse } from "@/lib/manga/browse-position";
import { mangaDetailHref, mangaReaderHref } from "@/lib/manga/routes";
import type { MangaError } from "@/lib/manga/types";
import { mangaLineName } from "@/lib/manga/line-name";
import { MangaSourceStatus, useMangaSourceSettings } from "./source-settings";
import { MangaCover, MangaFailure, MangaLoading, MangaVerificationNotice } from "./shared";
import { MangaClearDialog, MangaLocalWarning, useMangaLocalData, useMangaLocalNotice } from "./local-data";

function BookshelfCard({ record, progress, base, remove }: { record: BookshelfRecord; progress?: ReadingProgress; base: string; remove: () => void }) {
  const { language } = useLanguage(), copy = mangaLibraryCopy[language], ui = mangaCopy[language];
  const sourceSettings = useMangaSourceSettings(), sourceEnabled = !!sourceSettings.sources.find(s => s.id === record.item.providerId)?.enabled;
  const element = useRef<HTMLElement>(null);
  const [active, setActive] = useState(false), [attempt, setAttempt] = useState(0);
  const [verified, setVerified] = useState<{ key: string; result?: ShelfVerification; error?: MangaError }>();
  const signature = JSON.stringify(record.item), chapterId = progress?.chapterId;
  const key = JSON.stringify([signature, chapterId, attempt]);
  useEffect(() => {
    if (!element.current) return;
    if (typeof IntersectionObserver === "undefined") { setActive(true); return; }
    const observer = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { setActive(true); observer.disconnect(); } }, { rootMargin: "300px" });
    observer.observe(element.current); return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController(), item = JSON.parse(signature) as BookshelfRecord["item"];
    const runtime = mangaBrowserRuntime(), adapter = runtime.adapters.find(a => a.providerId === item.providerId)!;
    const stopPolicy = runtime.settings.subscribe(() => {
      const denied = runtime.settings.denied(item.providerId, "detail");
      if (runtime.settings.snapshot().loaded && denied) { controller.abort(denied); setVerified({ key, error: denied.diagnostic }); }
    });
    const verify = async () => {
      let release: (() => void) | undefined;
      try {
        release = await runtime.librarySlots.acquire(controller.signal);
        const result = await verifyBookshelfItem(item, chapterId, adapter, controller.signal, (operation, work) => mangaOperation(item.providerId, operation, controller.signal, work));
        if (!controller.signal.aborted) setVerified({ key, result });
      } catch (error) { if (!controller.signal.aborted) setVerified({ key, error: normalizeError(error, item.providerId, "detail") }); }
      finally { release?.(); }
    };
    void verify(); return () => { stopPolicy(); controller.abort(); };
  }, [active, signature, chapterId, key]);
  const current = verified?.key === key ? verified : undefined;
  const resume = current?.result?.state === "ready" && progress && current.result.images ? checkProgressResume(progress, progress, current.result.images, record.item.sourceId) : undefined;
  const state = sourceSettings.loaded && !sourceEnabled ? "disabled" : !active ? "unverified" : !current ? "checking" : current.error ? "failed" : current.result?.state !== "ready" ? current.result?.state : resume?.state ?? "no_progress";
  const context = new URLSearchParams({ from: "bookshelf", lang: language }).toString();
  const detailHref = mangaDetailHref(base, record.item, context);
  const remember = () => rememberBrowse(bookshelfBrowseKey(base), record.item);
  return <article ref={element} id={cardElementId(record.item)} className="manga-shelf-card" data-provider-id={record.item.providerId} data-item-id={record.item.itemId} data-source-id={record.item.sourceId} data-shelf-state={state}>
    <Link href={detailHref} prefetch={false} onClick={remember} aria-label={`${record.item.title} · ${ui.detail}`}><MangaCover item={record.item} /></Link>
    <div className="manga-shelf-copy"><span className="manga-eyebrow">{mangaLineName(record.item.providerId, sourceSettings.global.sources, language)}</span><h2><Link href={detailHref} prefetch={false} onClick={remember}>{record.item.title}</Link></h2>
      {!sourceSettings.challengeStatus && <MangaSourceStatus id={record.item.providerId} />}
      {state === "checking" && <MangaLoading label={copy.checking} />}{state === "unverified" && <p className="manga-muted">{copy.unverified}</p>}
      {state === "no_progress" && <p className="manga-muted">{copy.noProgress}</p>}
      {resume?.state === "valid" && current?.result?.state === "ready" && <p className="manga-shelf-progress" data-progress-page={resume.page} data-progress-offset={resume.offset} data-progress-chapter={progress?.chapterId}>{mangaText(copy.lastRead, { chapter: current.result.chapter?.title ?? progress!.chapterId, page: new Intl.NumberFormat(language).format(resume.page + 1), total: new Intl.NumberFormat(language).format(progress!.pageCount) })}</p>}
      {state === "chapter_missing" && <p role="status" className="manga-error">{copy.chapterMissing}</p>}{state === "identity_changed" && <p role="status" className="manga-error">{copy.identityChanged}</p>}{state === "content_changed" && <p role="status" className="manga-error">{copy.contentChanged}</p>}
      {!sourceSettings.challengeStatus && current?.error && <><MangaFailure error={current.error} retry={() => setAttempt(n => n + 1)} retryAllowed={sourceEnabled && (current.error.retryable || ["SOURCE_DISABLED", "SOURCE_CONFIG_UNAVAILABLE"].includes(current.error.code))} />{[404, 410].includes(current.error.httpStatus ?? 0) || current.error.code === "INVALID_REQUEST" ? <p>{copy.workUnavailable}</p> : null}</>}
      <div className="manga-detail-actions"><Link href={detailHref} prefetch={false} className="manga-button" onClick={remember}>{["chapter_missing", "identity_changed", "content_changed"].includes(state ?? "") ? copy.selectChapter : ui.detail}</Link>
        {sourceEnabled && resume?.state === "valid" && progress && <Link href={mangaReaderHref(base, { ...progress, sourceId: record.item.sourceId }, `${context}&resume=1`)} prefetch={false} scroll={false} className="manga-button manga-primary" onClick={remember}>{mangaReaderCopy[language].resume}</Link>}
        <button type="button" className="manga-button" aria-label={`${copy.unfavorite} · ${record.item.title}`} onClick={remove}>{copy.unfavorite}</button>
      </div>
    </div>
  </article>;
}

export function MangaBookshelfPage({ base }: { base: string }) {
  const { language } = useLanguage(), copy = mangaLibraryCopy[language];
  const { challengeStatus } = useMangaSourceSettings();
  const { bookshelf, progress, initialized, mutate } = useMangaLocalData();
  const [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false);
  const notice = useMangaLocalNotice();
  const restored = useRef(false);
  useEffect(() => {
    if (!initialized || restored.current) return;
    const saved = browsePosition(bookshelfBrowseKey(base));
    const item = saved && bookshelf.records.find(r => localItemKey(r.item) === localItemKey(saved))?.item;
    if (!item) { restored.current = true; return; }
    const timer = setTimeout(() => {
      const target = document.getElementById(cardElementId(item));
      if (target) { target.scrollIntoView({ block: "center" }); restored.current = true; }
    }, 50);
    return () => clearTimeout(timer);
  }, [base, initialized, bookshelf.records]);
  const remove = async (record: BookshelfRecord) => { const result = await mutate(storage => removeBookshelfItem(storage, record.item)); notice.report(result, "removed"); };
  const clean = async () => { const result = await mutate(storage => cleanMangaLocalRecords(storage, "bookshelf")); notice.report(result, "cleaned"); };
  const clear = async () => {
    if (busy) return; setBusy(true);
    const result = await mutate(storage => clearMangaLocalRecords(storage, "bookshelf"));
    notice.report(result, "shelfCleared"); setBusy(false); setConfirm(false);
  };
  return <section className="manga-bookshelf" data-bookshelf-count={bookshelf.records.length} data-local-ready={initialized}>
    <Link href={mangaHomeHref(`lang=${language}`)} className="manga-back"><ArrowLeft aria-hidden="true" size={18} />{copy.goSearch}</Link>
    <header className="manga-page-heading"><div className="manga-section-heading"><h1 id="manga-bookshelf-heading" tabIndex={-1}>{copy.bookshelf}</h1><button type="button" className="manga-button" disabled={!initialized || (!bookshelf.records.length && bookshelf.status === "ready")} aria-haspopup="dialog" onClick={() => setConfirm(true)}>{copy.clearShelf}</button></div><p>{copy.local}</p><p>{mangaText(copy.shelfLimit, { n: LIBRARY_LIMITS.shelf }, language)}</p></header>
    <MangaLocalWarning view={bookshelf} clean={() => void clean()} />
    {!!challengeStatus && !!bookshelf.records.length && <MangaVerificationNotice />}
    {!initialized && <MangaLoading />}{initialized && !bookshelf.records.length && <div className="manga-shelf-empty"><p role="status">{copy.shelfEmpty}</p><Link href={mangaHomeHref(`lang=${language}`)} className="manga-button manga-primary">{copy.goSearch}</Link></div>}
    <div className="manga-shelf-grid">{bookshelf.records.map(record => <BookshelfCard key={localItemKey(record.item)} record={record} progress={progress.find(p => localItemKey(p) === localItemKey(record.item))} base={base} remove={() => void remove(record)} />)}</div>
    <p role="status" className="manga-muted">{notice.message}</p>
    {confirm && <MangaClearDialog kind="bookshelf" cancel={() => setConfirm(false)} confirm={() => void clear()} busy={busy} />}
  </section>;
}

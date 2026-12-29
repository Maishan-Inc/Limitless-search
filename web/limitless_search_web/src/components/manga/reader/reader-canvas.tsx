"use client";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { mangaCopy, mangaText } from "@/lib/manga-i18n";
import { mangaReaderCopy } from "@/lib/manga-reader-i18n";
import { mangaNavigationCopy } from "@/lib/manga-navigation-i18n";
import { editingTarget, pageAt, pageLayout, readerColumns, readerWindow, READER_LIMITS } from "@/lib/manga/reader-core";
import { ReaderResources, type PageLoader } from "@/lib/manga/reader-resources";
import type { ReaderSettings } from "@/lib/manga/reader-storage";
import type { MangaImage } from "@/lib/manga/types";
import { MangaFailure, MangaVerificationNotice, ReaderSpinner } from "../shared";

export interface ReaderCanvasHandle { go(page: number, offset?: number): void; stop(): void; }
interface Props { active: boolean; entryOffset?: number; onPrepared: (id: string) => void; images: readonly MangaImage[]; loader: PageLoader; settings: ReaderSettings; resume: { page: number; offset: number }; onPosition(page: number, offset: number, read: number): void; onTap(): void; onReadingGesture(): void; reparse(): void; canReparse: boolean; }
function positionAt(offsets: readonly number[], y: number, columns: number, page: number, single: boolean) {
  const row = single ? page : pageAt(offsets, y);
  const height = offsets[row + 1] - offsets[row];
  return {
    page: single || Math.floor(page / columns) === row ? page : row * columns,
    offset: Math.max(0, Math.min(1, (y - (single ? 0 : offsets[row])) / height)),
  };
}

export const ReaderCanvas = forwardRef<ReaderCanvasHandle, Props>(function ReaderCanvas({ active, entryOffset, onPrepared, images, loader, settings, resume, onPosition, onTap, onReadingGesture, reparse, canReparse }, ref) {
  const { language } = useLanguage(), ui = mangaCopy[language], copy = mangaReaderCopy[language];
  const element = useRef<HTMLDivElement>(null), stopped = useRef(false);
  const [width, setWidth] = useState(0), [page, setPage] = useState(resume.page), [version, setVersion] = useState(0);
  const [ratios, setRatios] = useState<ReadonlyMap<number, number>>(new Map());
  const [pool, setPool] = useState<ReaderResources>();
  const [restoring, setRestoring] = useState(true);
  const anchor = useRef({ page: resume.page, offset: resume.offset });
  const pending = useRef<{ page: number; offset: number } | null>({ page: resume.page, offset: resume.offset });
  const syncedY = useRef<number | undefined>(undefined);
  const appliedLayout = useRef<{ layout: typeof layout; columns: number; single: boolean } | null>(null);
  const report = useRef(onPosition);
  const readingGesture = useRef(onReadingGesture);
  useLayoutEffect(() => { report.current = onPosition; }, [onPosition]);
  useEffect(() => { readingGesture.current = onReadingGesture; }, [onReadingGesture]);
  const columns = readerColumns(settings.mode, width);
  const single = settings.mode === "single";
  const layout = useMemo(() => pageLayout(images, width, ratios, columns), [images, width, ratios, columns]);
  const reportAnchor = useCallback((page: number, offset: number) => {
    if (pool?.needsVerification) return;
    const rowStart = page - page % columns;
    const visiblePages = Math.min(columns, images.length - rowStart);
    const bottom = element.current?.getBoundingClientRect().bottom;
    const finished = (!single || page === images.length - 1) && bottom !== undefined && bottom <= window.innerHeight + 1;
    const read = Math.max(page, rowStart + visiblePages * offset);
    report.current(page, offset, finished ? images.length : read);
  }, [single, columns, images.length, pool]);
  const pages = useMemo(() => active ? readerWindow(page, images.length, columns) : images.slice(0, columns).map(image => image.pageIndex), [active, page, images, columns]);
  const mounted = settings.mode === "single" ? [page] : pages;
  useEffect(() => {
    const resources = new ReaderResources(images, loader, () => {
      setVersion(n => n + 1);
      setRatios(before => {
        const next = new Map(before); let changed = false;
        for (const p of resources.indices()) { const data = resources.get(p)?.page; if (data && next.get(p) !== data.height / data.width) { next.set(p, data.height / data.width); changed = true; } }
        return changed ? next : before;
      });
    });
    // Synchronize the chapter-owned external resource pool with this mounted canvas.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPool(resources);
    return () => resources.dispose();
  }, [images, loader]);
  useEffect(() => {
    if (!element.current) return;
    const observer = new ResizeObserver(entries => setWidth(entries[0].contentRect.width));
    observer.observe(element.current); return () => observer.disconnect();
  }, []);
  useEffect(() => { pool?.setWindow(pages, page, columns); }, [pool, pages, page, columns]);
  // Controls overlay the pages; showing/hiding them never moves the reading anchor.
  const inset = useCallback(() => 0, []);
  const scrollToAnchor = useCallback((position: { page: number; offset: number }) => {
    if (!element.current || !width) return;
    const y = element.current.getBoundingClientRect().top + window.scrollY;
    const row = Math.floor(position.page / columns);
    const top = single ? 0 : layout.offsets[row];
    const height = layout.offsets[row + 1] - layout.offsets[row];
    window.scrollTo({ top: Math.max(0, y + top + height * position.offset - inset()), behavior: "instant" });
    syncedY.current = window.scrollY;
  }, [width, layout, single, columns, inset]);
  const go = useCallback((requested: number, offset = 0) => {
    if (stopped.current) return;
    const p = Math.max(0, Math.min(images.length - 1, requested));
    anchor.current = { page: p, offset }; pending.current = { ...anchor.current }; setPage(p); setRestoring(true);
    report.current(p, offset, p + offset);
  }, [images.length]);
  useImperativeHandle(ref, () => ({ go, stop: () => { stopped.current = true; pool?.dispose(); } }), [go, pool]);
  const standby = useRef(!active);
  useLayoutEffect(() => {
    if (stopped.current || !width || !pool) return;
    if (!active) {
      if (pool.get(0)?.state === "ready") onPrepared(images[0].chapterId);
      return;
    }
    if (standby.current && entryOffset !== undefined) {
      standby.current = false;
      const row = single ? 0 : pageAt(layout.offsets, entryOffset);
      const offset = Math.min(1, (entryOffset - layout.offsets[row]) / (layout.offsets[row + 1] - layout.offsets[row]));
      anchor.current = pending.current = { page: row * columns, offset };
      // The virtual window must match the incoming DOM scroll offset before the next paint.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPage(row * columns);
    }
    const previous = appliedLayout.current;
    if (!pending.current && previous?.layout === layout && previous.single === single) return;
    appliedLayout.current = { layout, single, columns };
    // A late image measurement must not pull the viewport back out of the following chapter.
    if (!pending.current && element.current && element.current.getBoundingClientRect().bottom <= 0) return;
    // Image decoding and a wheel/scrollbar jump can land in the same frame.
    // Read the browser's position against the old row sizes before correcting the new ones.
    if (!pending.current && previous && element.current && window.scrollY !== syncedY.current) {
      const y = inset() - element.current.getBoundingClientRect().top;
      const actual = positionAt(previous.layout.offsets, y, previous.columns, anchor.current.page, previous.single);
      anchor.current = actual;
      setPage(actual.page);
      reportAnchor(actual.page, actual.offset);
    }
    const position = pending.current ?? anchor.current;
    scrollToAnchor(position);
    if (pending.current) {
      const resource = pool.get(position.page), data = resource?.page;
      if (resource?.state === "failed" || (data && ratios.get(position.page) === data.height / data.width)) {
        pending.current = null;
        // Complete restoration only after the decoded image's layout has reached the DOM.
        setRestoring(false); reportAnchor(position.page, position.offset);
      }
    }
  }, [active, entryOffset, images, onPrepared, single, columns, width, pool, layout, ratios, version, scrollToAnchor, inset, page, restoring, reportAnchor]);
  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const scroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0; if (stopped.current || !element.current || !width || window.scrollY === syncedY.current) return;
        if (pending.current) {
          pending.current = null;
          setRestoring(false);
        }
        syncedY.current = window.scrollY;
        const y = inset() - element.current.getBoundingClientRect().top;
        const actual = positionAt(layout.offsets, y, columns, page, single);
        anchor.current = actual; setPage(actual.page); reportAnchor(actual.page, actual.offset);
      });
    };
    window.addEventListener("scroll", scroll, { passive: true });
    return () => { window.removeEventListener("scroll", scroll); cancelAnimationFrame(frame); };
  }, [active, layout, width, inset, page, single, columns, reportAnchor]);
  useEffect(() => {
    if (!active) return;
    const key = (event: KeyboardEvent) => {
      if (stopped.current || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || editingTarget(event.target) || document.querySelector("dialog[open]")) return;
      const forward = settings.direction === "ltr" ? "ArrowRight" : "ArrowLeft", back = settings.direction === "ltr" ? "ArrowLeft" : "ArrowRight";
      if (event.key === forward || event.key === back || event.key === "Home" || event.key === "End") {
        event.preventDefault(); readingGesture.current(); go(event.key === "Home" ? 0 : event.key === "End" ? images.length - 1 : page + (event.key === forward ? 1 : -1));
      }
      if (["PageDown", "PageUp", "ArrowDown", "ArrowUp"].includes(event.key)) readingGesture.current();
    };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, [active, go, page, settings.direction, images.length]);
  const gesture = useRef<{ x: number; y: number; id: number } | null>(null);
  const stats = pool?.stats();
  return <>
    {active && pool?.needsVerification && <div className="manga-reader-verification"><MangaVerificationNotice /></div>}
    {active && restoring && !pool?.needsVerification && !pool?.get(page)?.error && <ReaderSpinner centered />}
    <div ref={element} className="manga-reader-canvas" role="group" tabIndex={0} aria-label={mangaNavigationCopy[language].toggle} data-mode={settings.mode} data-active={active} data-columns={columns} data-current-page={page} data-restoring={restoring} data-resource-entries={stats?.entries ?? 0} data-active-requests={stats?.active ?? 0} data-blob-urls={stats?.urls ?? 0} data-cache-bytes={stats?.bytes ?? 0} data-request-concurrency={stats?.concurrency ?? 1}
      onPointerDown={event => {
        if (editingTarget(event.target)) { gesture.current = null; return; }
        if (event.pointerType === "touch" && event.isPrimary && event.button === 0) gesture.current = { x: event.clientX, y: event.clientY, id: event.pointerId }; else gesture.current = null;
      }}
      onPointerCancel={() => { gesture.current = null; }}
      onPointerUp={event => {
        const start = gesture.current; gesture.current = null;
        if (!start || start.id !== event.pointerId || settings.mode !== "single") return;
        const dx = event.clientX - start.x, dy = event.clientY - start.y;
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) { onReadingGesture(); go(page + ((dx < 0) === (settings.direction === "ltr") ? 1 : -1)); }
      }}
      onWheel={event => { if (event.deltaX || event.deltaY) onReadingGesture(); }}
      onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); onTap(); } }}>
      {!single && <div aria-hidden="true" style={{ height: layout.offsets[Math.floor(mounted[0] / columns)] }} />}
      <div className="manga-reader-grid">
      {mounted.map(p => {
        const image = images[p], resource = pool?.get(p), data = resource?.page;
        return <figure key={image.imageId} className="manga-reader-page" data-page-index={p} data-image-id={image.imageId} data-image-state={resource?.state ?? "loading"} style={{ height: width ? layout.heights[p] : undefined, minHeight: width ? undefined : "70vh" }} aria-label={mangaText(copy.progress, { page: p + 1, total: images.length, percent: Math.round((p + 1) / images.length * 100) }, language)}>
          {/* Blob images are already validated and decoded; Next image optimization would change this path. */}
          {data ?
            // eslint-disable-next-line @next/next/no-img-element
            <img src={data.url} width={data.width} height={data.height} alt={`${ui.reader} · ${ui.page.replace("{n}", String(p + 1))}`} draggable={false} /> : <div className="manga-reader-placeholder">
            {pool?.needsVerification ? null : resource?.error ? <><p>{resource.error.code === "EXPIRED_IMAGE" ? copy.expired : copy.pageFailed}</p><MangaFailure error={resource.error} retry={resource.attempts <= READER_LIMITS.retries && resource.error.code !== "EXPIRED_IMAGE" ? () => pool?.retry(p) : undefined} />
              {resource.error.code === "EXPIRED_IMAGE" && canReparse && <button className="manga-button" onClick={reparse}>{copy.reparse}</button>}
              {resource.attempts > READER_LIMITS.retries && <p>{copy.retryLimit}</p>}</> : !(active && restoring) && <ReaderSpinner />}
          </div>}
        </figure>;
      })}
      </div>
      {!single && <div aria-hidden="true" style={{ height: layout.total - layout.offsets[Math.floor(mounted[mounted.length - 1] / columns) + 1] }} />}
    </div>
  </>;
});

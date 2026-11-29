"use client";

import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen } from "lucide-react";
import { ReaderBottomBar, ReaderTopBar, useReaderControls } from "@/components/manga/reader/reader-bars";
import { ReaderDialog } from "@/components/manga/reader/reader-dialog";
import { ChapterBoundary, useReaderSession } from "@/components/manga/reader/chapter-boundary";
import { useLanguage } from "@/lib/i18n";
import { mangaReaderCopy } from "@/lib/manga-reader-i18n";
import { mangaNavigationCopy } from "@/lib/manga-navigation-i18n";
import { novelCopy } from "@/lib/novels/copy";
import { backgrounds, defaultTextSettings, readNovelProgress, readTextSettings, saveNovelProgress, saveTextSettings, textSizes, type TextSettings } from "@/lib/novels/reader-storage";
import { chapterUrl, type Novel, type NovelChapter } from "@/lib/novels/types";
import { NovelCatalog } from "./catalog";
import { ChapterBody } from "./chapter-body";
import { NovelDownloadButton } from "./download";
import { Remote } from "./remote";

type Position = { percent: number; seekable: boolean };

function ReadingText({ chapter, bookId, viewport, onPosition, active, entryOffset, onPrepared, fontFamily, volume, children }: {
  chapter: NovelChapter; bookId: string; viewport: RefObject<HTMLDivElement | null>; onPosition: (value: Position) => void;
  active: boolean; entryOffset?: number; onPrepared: (id: string) => void; fontFamily?: string; volume: string; children: ReactNode;
}) {
  const { language } = useLanguage();
  const article = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!active) { onPrepared(chapter.id); return; }
    const el = viewport.current!, content = article.current!;
    const distance = () => Math.max(0, content.offsetHeight - el.clientHeight);
    const saved = readNovelProgress(bookId);
    el.scrollTo(0, entryOffset ?? (saved?.chapter === chapter.id ? distance() * saved.fraction : 0));
    let fraction = 0;
    let lastPercent = -1, couldSeek = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const save = () => {
      clearTimeout(timer);
      saveNovelProgress(bookId, chapter.id, fraction);
    };
    const measure = () => {
      const max = distance();
      fraction = max > 0 ? Math.min(1, Math.max(0, el.scrollTop / max)) : 1;
      const percent = Math.round(fraction * 100), seekable = max > 0;
      if (percent !== lastPercent || seekable !== couldSeek) {
        lastPercent = percent;
        couldSeek = seekable;
        onPosition({ percent, seekable });
      }
    };
    const changed = () => { measure(); clearTimeout(timer); timer = setTimeout(save, 200); };
    measure();
    save();
    const observer = new ResizeObserver(changed);
    observer.observe(el);
    observer.observe(content);
    el.addEventListener("scroll", changed, { passive: true });
    window.addEventListener("pagehide", save);
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", changed);
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [active, entryOffset, bookId, chapter.id, viewport, onPosition, onPrepared]);

  return <article className="novel-prose" ref={article} lang="zh-CN">
      <header>{volume && <p>{volume}</p>}<h2>{chapter.title}</h2>
        {chapter.excerpt && <small className="novel-excerpt">{novelCopy[language].excerpt}</small>}
      </header>
      <div className="novel-paragraphs" style={{ fontFamily }}>{chapter.paragraphs.map((p, i) => <p key={i}>{p}</p>)}</div>
      {children}
  </article>;
}

type NovelReaderProps = {
  book: Novel; chapterId: string; detailHref: (id: string) => string; chapterHref: (id: string) => string;
};
export function NovelReader(props: NovelReaderProps) {
  const session = useReaderSession();
  const chapterId = session.start.split("/read/")[1] || props.chapterId;
  return <NovelReaderSession key={session.key} {...props} chapterId={chapterId} replaceChapter={session.replaceChapter} />;
}

function NovelReaderSession({ book, chapterId: initialChapterId, detailHref, chapterHref, replaceChapter }: NovelReaderProps & { replaceChapter: (href: string) => void }) {
  const [continued, setContinued] = useState<{ id: string; offset: number }>();
  const chapterId = continued?.id ?? initialChapterId;
  const [warming, setWarming] = useState<string>(), [prepared, setPrepared] = useState<string>();
  const { language } = useLanguage();
  const copy = novelCopy[language], ui = mangaReaderCopy[language];
  const { controls, onLock, onTap, onReadingGesture, surface } = useReaderControls();
  const [dialog, setDialog] = useState<"catalog" | "settings" | null>(null);
  const [settings, setSettings] = useState(readTextSettings);
  const [position, setPosition] = useState<Position | null>(null);
  const percent = position?.percent ?? 0;
  const viewport = useRef<HTMLDivElement>(null);
  const index = book.chapters.findIndex(ch => ch.id === chapterId), entry = book.chapters[index];
  const previous = book.chapters.slice(0, Math.max(0, index)).findLast(ch => ch.available);
  const next = index < 0 ? undefined : book.chapters.slice(index + 1).find(ch => ch.available);
  const updateSettings = (value: TextSettings) => { setSettings(value); saveTextSettings(value); };
  const neighbours = <>
    {previous ? <Link className="manga-button" href={chapterHref(previous.id)} prefetch={false}><ArrowLeft size={16} aria-hidden="true" />{copy.previous}</Link>
      : <button className="manga-button" disabled>{copy.previous}</button>}
    {next ? <Link className="manga-button" href={chapterHref(next.id)} prefetch={false}>{copy.next}<ArrowRight size={16} aria-hidden="true" /></Link>
      : <button className="manga-button" disabled>{copy.next}</button>}
  </>;

  return <section className="manga-reader novel-reader" {...surface} data-chapter-id={chapterId} data-background={settings.background}
    data-controls-visible={controls.visible} data-controls-locked={controls.locked} style={{ fontSize: settings.size }}>
    <ReaderTopBar visible={controls.visible} source={copy.name} title={book.title} chapter={entry?.title ?? ""} label={copy.preview} leading={<>
      <Link className="manga-button" href={detailHref(chapterId)}><ArrowLeft size={16} aria-hidden="true" />{copy.detail}</Link>
      <button className="manga-button" aria-haspopup="dialog" onClick={() => setDialog("catalog")}><BookOpen size={16} aria-hidden="true" />{copy.catalog}</button>
    </>}>{neighbours}
    </ReaderTopBar>
    {entry?.available ? <div ref={viewport} className="novel-reader-scroll" role="region" tabIndex={0} aria-label={mangaNavigationCopy[language].toggle}
      onWheel={onReadingGesture} onKeyDown={e => { if (e.target === e.currentTarget && e.key === "Enter") { e.preventDefault(); onTap(); } }}>
      {(next && warming === next.id ? [entry, next] : [entry]).map(ch => <div key={ch.id} className="novel-chapter-pane" data-active={ch.id === chapterId}>
        <Remote<NovelChapter> url={chapterUrl(book.id, ch.id)}>{chapter => <ChapterBody chapter={chapter}>{fontFamily =>
          <ReadingText chapter={chapter} bookId={book.id} viewport={viewport} volume={ch.volume} fontFamily={fontFamily}
            active={ch.id === chapterId} entryOffset={continued?.offset} onPrepared={setPrepared} onPosition={setPosition}>
            {ch.id === chapterId && <nav className="novel-chapter-end" aria-label={copy.catalog}>{neighbours}<NovelDownloadButton book={book} index={index} /></nav>}
          </ReadingText>}</ChapterBody>}</Remote>
        {ch.id === chapterId && position && next && <ChapterBoundary key={next.id} viewport={viewport} ready={!dialog && prepared === next.id}
          onNear={() => setWarming(next.id)} onCross={offset => {
            replaceChapter(chapterHref(next.id));
            setContinued({ id: next.id, offset }); setPrepared(undefined); setWarming(undefined);
          }} />}
      </div>)}
    </div> : <p role="status">{entry ? copy.unavailable : ui.chapterUnknown}</p>}
    <ReaderBottomBar controls={controls} canLock={position !== null} onLock={onLock} onSettings={() => setDialog("settings")}
      seekLabel={copy.progress} progress={copy.progress + " · " + percent + "%"} percent={percent}
      position={percent} max={100} disabled={!position?.seekable} onSeek={value => {
        const el = viewport.current;
        const current = el?.querySelector<HTMLElement>('.novel-chapter-pane[data-active=true] .novel-prose');
        if (el && current) el.scrollTop = value / 100 * Math.max(0, current.offsetHeight - el.clientHeight);
      }} />
    {dialog === "catalog" && <ReaderDialog title={copy.catalog} close={() => setDialog(null)}>
      <NovelCatalog book={book} current={chapterId} chapterHref={chapterHref} close={() => setDialog(null)} />
    </ReaderDialog>}
    {dialog === "settings" && <ReaderDialog title={ui.settings} close={() => setDialog(null)}>
      <div className="manga-reader-settings">
        <label>{copy.fontSize}<select value={settings.size} onChange={e => updateSettings({ ...settings, size: Number(e.target.value) as TextSettings["size"] })}>
          {textSizes.map(size => <option key={size} value={size}>{size} px</option>)}
        </select></label>
        <label>{ui.background}<select value={settings.background} onChange={e => updateSettings({ ...settings, background: e.target.value as TextSettings["background"] })}>
          {backgrounds.map(bg => <option key={bg} value={bg}>{ui[bg]}</option>)}
        </select></label>
        <button className="manga-button" onClick={() => updateSettings(defaultTextSettings)}>{ui.reset}</button>
        <p className="manga-muted">{ui.local}</p>
      </div>
    </ReaderDialog>}
  </section>;
}

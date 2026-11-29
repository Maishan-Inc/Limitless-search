"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen } from "lucide-react";
import { MangaCover } from "@/components/manga/shared";
import { ReaderDialog } from "@/components/manga/reader/reader-dialog";
import { useLanguage } from "@/lib/i18n";
import { mangaCountText } from "@/lib/manga-count-i18n";
import { mangaCopy } from "@/lib/manga-i18n";
import { mangaReaderCopy } from "@/lib/manga-reader-i18n";
import { novelCopy } from "@/lib/novels/copy";
import { readNovelProgress } from "@/lib/novels/reader-storage";
import type { Novel } from "@/lib/novels/types";
import { NovelCatalog } from "./catalog";
import { NovelDownloadButton } from "./download";

export function NovelDetail({ book, back, focus, chapterHref }: {
  book: Novel; back: string; focus?: string; chapterHref: (id: string) => string;
}) {
  const { language } = useLanguage();
  const copy = novelCopy[language], ui = mangaCopy[language];
  const [summary, setSummary] = useState(false);
  const [saved] = useState(() => readNovelProgress(book.id));
  const first = book.chapters.find(ch => ch.available);
  const resume = book.chapters.find(ch => ch.available && ch.id === saved?.chapter);
  const downloadIndex = book.chapters.findIndex(ch => ch.available && ch.id === (focus || resume?.id || first?.id));
  const count = mangaCountText("chapters", book.chapters.length, language);
  const heading = <><h1 lang="zh-CN">{book.title}</h1><span className="manga-detail-type">{copy.name}</span></>;

  return <div className="manga-detail-page novel-detail">
    <Link className="manga-back" href={back}><ArrowLeft size={16} aria-hidden="true" />{copy.back}</Link>
    <article className="manga-detail">
      <div className="manga-detail-mobile-heading">{heading}</div>
      <MangaCover item={{ title: book.title, coverUrl: book.cover }} />
      <div className="manga-detail-copy">
        <div className="manga-detail-title-row">{heading}</div>
        {book.description && <button className="manga-detail-description" aria-label={ui.summary} aria-haspopup="dialog" onClick={() => setSummary(true)}>{book.description}</button>}
        <dl className="manga-detail-meta">
          {book.author && <div><dt>{ui.authors}</dt><dd>{book.author}</dd></div>}
          <div><dt>{copy.catalog}</dt><dd>{count}</dd></div>
        </dl>
        <div className="manga-detail-actions">
          {first && <Link className="manga-button manga-primary" href={chapterHref((resume || first).id)}>
            <BookOpen size={16} aria-hidden="true" />{resume ? mangaReaderCopy[language].resume : copy.preview}
          </Link>}
          {first && <NovelDownloadButton book={book} index={downloadIndex >= 0 ? downloadIndex : book.chapters.indexOf(first)} />}
        </div>
        {resume && <p className="novel-last-read">{resume.title}</p>}
        <p className="novel-source-note">{book.fullTextConfigured ? copy.fullTextSource : copy.officialSource}</p>
      </div>
    </article>
    <section className="manga-catalog" aria-labelledby="novel-catalog">
      <div className="manga-section-heading manga-line-heading"><h2 id="novel-catalog">{copy.catalog}</h2><span className="manga-muted">{count}</span></div>
      <NovelCatalog book={book} current={focus} chapterHref={chapterHref} />
    </section>
    {summary && <ReaderDialog title={ui.summary} close={() => setSummary(false)} className="manga-summary-dialog"><p className="manga-synopsis" lang="zh-CN">{book.description}</p></ReaderDialog>}
  </div>;
}

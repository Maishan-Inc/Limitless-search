"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDownUp, LockKeyhole } from "lucide-react";
import { ChapterRangeTabs } from "@/components/manga/chapter-ranges";
import { useLanguage } from "@/lib/i18n";
import { CHAPTER_RANGE_SIZE } from "@/lib/manga/chapter-navigation";
import { mangaCopy } from "@/lib/manga-i18n";
import { mangaUnifiedCopy } from "@/lib/manga-unified-i18n";
import { novelCopy } from "@/lib/novels/copy";
import type { CatalogEntry, Novel } from "@/lib/novels/types";

export function NovelCatalog({ book, current, chapterHref, close }: {
  book: Novel; current?: string; chapterHref: (id: string) => string; close?: () => void;
}) {
  const { language } = useLanguage();
  const copy = novelCopy[language], ui = mangaCopy[language];
  const [filter, setFilter] = useState(""), [reverse, setReverse] = useState(false);
  const [page, setPage] = useState(() => Math.floor(Math.max(0, book.chapters.findIndex(ch => ch.id === current)) / CHAPTER_RANGE_SIZE));
  const currentLink = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    currentLink.current?.scrollIntoView({ block: "nearest" });
  }, [current]);
  const matching = useMemo(() => {
    const search = filter.trim().toLocaleLowerCase();
    return search ? book.chapters.filter(ch => ch.title.toLocaleLowerCase().includes(search)) : book.chapters;
  }, [book.chapters, filter]);
  const ranges = Array.from({ length: Math.ceil(matching.length / CHAPTER_RANGE_SIZE) }, (_, index) => ({
    index, from: index * CHAPTER_RANGE_SIZE + 1, to: Math.min((index + 1) * CHAPTER_RANGE_SIZE, matching.length),
  }));
  const shown = matching.slice(page * CHAPTER_RANGE_SIZE, (page + 1) * CHAPTER_RANGE_SIZE);
  if (reverse) shown.reverse();
  const volumes: { name: string; entries: CatalogEntry[] }[] = [];
  for (const chapter of shown) {
    const last = volumes.at(-1);
    if (last?.name === chapter.volume) last.entries.push(chapter);
    else volumes.push({ name: chapter.volume, entries: [chapter] });
  }

  return <>
    {!!book.chapters.length && <div className="manga-catalog-tools">
      <label><span className="sr-only">{ui.chapterSearch}</span><input type="search" placeholder={ui.chapterSearch} value={filter}
        onChange={event => { setFilter(event.target.value); setPage(0); }} /></label>
      <button type="button" className="manga-button" aria-pressed={reverse} onClick={() => { setReverse(!reverse); setPage(reverse ? 0 : Math.max(0, ranges.length - 1)); }}>
        <ArrowDownUp size={15} aria-hidden="true" />{reverse ? ui.reverseOrder : mangaUnifiedCopy[language].ascending}
      </button>
    </div>}
    {ranges.length > 1 && <ChapterRangeTabs ranges={ranges} active={page} select={setPage} reverse={reverse} />}
    {volumes.map(({ name, entries }) => <section key={entries[0].id} className="novel-volume">
      {name && <h3 lang="zh-CN">{name}</h3>}
      <ul className="novel-chapters">{entries.map(ch => <li key={ch.id}>
        {ch.available ? <Link href={chapterHref(ch.id)} prefetch={false} onClick={close} ref={ch.id === current ? currentLink : undefined}
          aria-current={ch.id === current ? "page" : undefined}>
          <span lang="zh-CN">{ch.title}</span>{ch.excerptOnly && !book.fullTextConfigured && <small>{copy.excerpt}</small>}
        </Link> : <span className="novel-locked" aria-disabled="true"><span lang="zh-CN">{ch.title}</span><small><LockKeyhole size={12} aria-hidden="true" />{copy.unavailable}</small></span>}
      </li>)}</ul>
    </section>)}
    {!shown.length && <p className="manga-muted" role="status">{ui.emptyCatalog}</p>}
  </>;
}

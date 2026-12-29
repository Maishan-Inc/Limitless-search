"use client";
import { useEffect } from "react";
import Link from "next/link";
import { MangaCover } from "@/components/manga/shared";
import { useLanguage } from "@/lib/i18n";
import { novelCopy } from "@/lib/novels/copy";
import type { NovelSummary } from "@/lib/novels/types";
import { novelHref } from "@/lib/novels/routes";
import type { SearchStatusListener } from "@/lib/home-search";
import { useNovelResource } from "./remote";
import { ContentSkeleton } from "../ui/content-skeleton";
import "./novels.css";

export default function NovelResults({ base, keyword, ticket, onStatus, onRetry }: {
  base: string; keyword: string; ticket: string; onRetry: () => void; onStatus: SearchStatusListener;
}) {
  const { language } = useLanguage(), copy = novelCopy[language];
  const result = useNovelResource<NovelSummary[]>(`/api/novels/search?q=${encodeURIComponent(keyword)}`, ticket);
  const busy = result.status === "loading", found = result.status === "ready" && result.value.length > 0;
  useEffect(() => onStatus(busy, found), [busy, found, onStatus]);
  return <section className="manga-shell manga-home-results novel-search-results home-results" aria-labelledby="novel-search-heading">
    <h2 id="novel-search-heading">{copy.results}</h2>
    {result.status === "loading" ? <ContentSkeleton shape="manga" label={copy.loading} />
      : result.status === "disabled" ? <p role="status">{copy.disabled}</p>
      : result.status === "ready" ? result.value.length ? <ul className="manga-results-grid manga-unified-results novel-results">{result.value.map((item, i) =>
        <li key={item.id} className="search-result-card" style={{ animationDelay: `${Math.min(i, 6) * 32}ms` }}>
          <Link className="manga-card manga-work-card novel-result" href={novelHref(base, { lang: language, q: keyword }, item.id)}>
            <MangaCover item={{ title: item.title, coverUrl: item.cover }} />
            <div className="manga-card-copy">
              <h3 title={item.title}>{item.title}</h3>
              {item.author && <p className="novel-author" title={item.author}>{item.author}</p>}
              {item.description && <p className="novel-blurb">{item.description}</p>}
            </div>
          </Link>
        </li>)}</ul> : <p role="status">{copy.empty}</p>
      : <p role="alert">{result.errorMessage} <button className="novel-link" onClick={result.challenge ? result.retry : onRetry}>{copy.retry}</button></p>}
  </section>;
}

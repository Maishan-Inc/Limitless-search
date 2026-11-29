"use client";
import { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { novelCopy } from "@/lib/novels/copy";
import type { NovelSummary } from "@/lib/novels/types";
import { novelHref } from "@/lib/novels/routes";
import type { PublicNovelConfig } from "@/lib/novels/settings";
import type { SearchStatusListener } from "@/lib/home-search";
import { useNovelResource } from "./remote";
import { ContentSkeleton } from "../ui/content-skeleton";
import "./novels.css";

export default function NovelResults({ base, keyword, config, onStatus }: {
  base: string; keyword: string; config: PublicNovelConfig; onStatus: SearchStatusListener;
}) {
  const { language } = useLanguage(), copy = novelCopy[language];
  const result = useNovelResource<NovelSummary[]>(`/api/novels/search?q=${encodeURIComponent(keyword)}`);
  const busy = result.status === "loading", found = result.status === "ready" && result.value.length > 0;
  useEffect(() => onStatus(busy, found), [busy, found, onStatus]);
  return <section className="novel-panel home-results">
    <h2>{copy.results}</h2>
    <p className="novel-muted">{config.fullTextConfigured ? copy.fullTextSource : copy.officialSource}</p>
    {result.status === "loading" ? <ContentSkeleton shape="novel" label={copy.loading} />
      : result.status === "disabled" ? <p role="status">{copy.disabled}</p>
      : result.status === "ready" ? result.value.length ? <ul className="novel-results">{result.value.map((item, i) =>
        <li key={item.id} className="search-result-card" style={{ animationDelay: `${Math.min(i, 6) * 32}ms` }}>
          <Link className="novel-result" href={novelHref(base, { lang: language, q: keyword }, item.id)}>
            {item.cover ? <Image className="novel-cover" unoptimized src={item.cover} width={100} height={140} alt=""/>
              : <span className="novel-cover novel-cover-empty"><BookOpen aria-hidden="true" /></span>}
            <div><h3>{item.title}</h3><p className="novel-muted">{item.author}</p><p className="novel-blurb">{item.description}</p></div>
          </Link>
        </li>)}</ul> : <p role="status">{copy.empty}</p>
      : <p role="alert">{copy.error} <button className="novel-link" onClick={result.retry}>{copy.retry}</button></p>}
  </section>;
}

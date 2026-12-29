"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ContentSkeleton } from "../ui/content-skeleton";
import Link from "next/link";
import { BookOpen, LoaderCircle } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { mangaCopy, mangaErrorText } from "@/lib/manga-i18n";
import { mangaUnifiedCopy } from "@/lib/manga-unified-i18n";
import { siteChallengeText } from "@/lib/site-api";
import { mangaCountText } from "@/lib/manga-count-i18n";
import { mangaResultsCopy } from "@/lib/manga-results-i18n";
import { mangaContentLanguageName } from "@/lib/manga-language-i18n";
import { mangaDate, sourceUpdatedTime } from "@/lib/manga/format";
import { mangaUpdateBadge } from "@/lib/manga/card-display";
import { mangaDetailHref } from "@/lib/manga/routes";
import { cardElementId, rememberBrowse, searchBrowseKey } from "@/lib/manga/browse-position";
import type { MangaError, MangaItem } from "@/lib/manga/types";

export function MangaLoading({ label, shape = "text" }: { label?: string; shape?: "text" | "detail" | "catalog" }) {
  const { language } = useLanguage();
  return <ContentSkeleton shape={shape} label={label || mangaCopy[language].loading} />;
}

export function ReaderSpinner({ centered = false }: { centered?: boolean }) {
  const { language } = useLanguage();
  return <span role="status" className={centered ? "reader-spinner reader-spinner-centered" : "reader-spinner"}>
    <LoaderCircle size={28} aria-hidden="true" className="animate-spin" /><span className="sr-only">{mangaCopy[language].loading}</span>
  </span>;
}

export function MangaVerificationNotice() {
  const { language } = useLanguage();
  return <div role="alert" className="manga-error" data-error-code="CLOUDFLARE_CHALLENGE">
    <p>{siteChallengeText[language]}</p>
    <button type="button" className="manga-button" onClick={() => window.location.reload()}>{mangaUnifiedCopy[language].refresh}</button>
  </div>;
}

export function MangaFailure({ error, retry, retryAllowed = error.retryable }: { error: MangaError; retry?: () => void; retryAllowed?: boolean }) {
  const { language } = useLanguage();
  const ui = mangaCopy[language];
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    const until = Date.now() + (error.retryAfterMs ?? 0);
    const tick = () => setRemaining(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    tick();
    if (!error.retryAfterMs) return;
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [error.code, error.retryAfterMs]);
  if (error.code === "CLOUDFLARE_CHALLENGE") return <MangaVerificationNotice />;
  return <div role="status" className="manga-error" data-error-code={error.code} data-http-status={error.httpStatus}>
    <p>{mangaErrorText(error, language)} <span className="manga-code">{error.code}{error.httpStatus ? ` · HTTP ${error.httpStatus}` : ""}</span></p>
    {retry && retryAllowed && <button type="button" className="manga-button" disabled={remaining > 0} onClick={retry}>{remaining ? mangaCountText("retryIn", remaining, language) : ui.retry}</button>}
  </div>;
}

export function MangaCover({ item, badge }: { item: Pick<MangaItem, "coverUrl" | "title">; badge?: ReactNode }) {
  const { language } = useLanguage();
  const [failedUrl, setFailedUrl] = useState<string>(), [loadedUrl, setLoadedUrl] = useState<string>();
  const url = item.coverUrl && /^https:\/\//i.test(item.coverUrl) ? item.coverUrl : undefined;
  return <div className="manga-cover" data-loading={!!url && url !== failedUrl && url !== loadedUrl || undefined}>
    {url && failedUrl !== url ?
      // Source covers retain the original URL; no remote-image relay is introduced.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt={item.title} loading="lazy" referrerPolicy="no-referrer" onLoad={() => setLoadedUrl(url)} onError={() => setFailedUrl(url)} /> :
      <div className="manga-cover-placeholder" role="img" aria-label={mangaCopy[language].coverMissing}><BookOpen aria-hidden="true" /><span>{mangaCopy[language].coverMissing}</span></div>}
    {badge && <span className="manga-update-badge">{badge}</span>}
  </div>;
}

export function MangaCard({ item, base, context, showUpdated = false }: { item: MangaItem; source?: string; base: string; context: string; showUpdated?: boolean }) {
  const { language } = useLanguage();
  const ui = mangaCopy[language];
  const publication = item.publication && item.publication !== "unknown" ? ui[item.publication] : undefined;
  const metadata = [mangaContentLanguageName(item.contentLanguage ?? "zh", language), publication].filter(Boolean).join(" / ");
  const updated = sourceUpdatedTime(item.updatedAt);
  const props = { id: cardElementId(item), className: "manga-card", onClick: () => rememberBrowse(searchBrowseKey(base, context), item), "data-provider-id": item.providerId, "data-item-id": item.itemId, "data-source-id": item.sourceId, "data-content-language": item.contentLanguage ?? "zh" };
  const content = <>
    <MangaCover item={item} badge={mangaUpdateBadge(item, language)} />
    <div className="manga-card-copy"><h3 title={item.title}>{item.title}</h3>
      <p className="manga-card-meta" title={metadata}>{metadata}</p>
      {item.authors?.length ? <p className="manga-card-authors" title={item.authors.join(" / ")}>{item.authors.join(" / ")}</p> : null}
      {showUpdated && <p className={updated === null ? "sr-only" : "manga-card-updated"} data-update-known={updated !== null}>{updated === null ? mangaResultsCopy[language].updatedUnknown : `${mangaResultsCopy[language].updated} · ${mangaDate(item.updatedAt!, language)}`}</p>}
    </div>
  </>;
  return <Link {...props} href={mangaDetailHref(base, item, context)}>{content}</Link>;
}

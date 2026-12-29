"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { mangaHomeHref, type SearchStatusListener } from "@/lib/home-search";
import { siteCopy } from "@/lib/site-i18n";
import { useLanguage } from "@/lib/i18n";
import { mangaCopy, mangaErrorText } from "@/lib/manga-i18n";
import { isMangaGatewayError } from "@/lib/manga/errors";
import { mangaUnifiedCopy } from "@/lib/manga-unified-i18n";
import { mangaSourceCopy } from "@/lib/manga-source-i18n";
import { mangaBrowserRuntime } from "@/lib/manga/browser-runtime";
import { browsePosition, cardElementId, searchBrowseKey } from "@/lib/manga/browse-position";
import { MangaSearchController } from "@/lib/manga/search-controller";
import { parseSearchContext, searchContextParams, siteMangaSearchContext } from "@/lib/manga/routes";
import type { ProviderId, SourceSearchResult } from "@/lib/manga/types";
import { prepareMangaSearchResults } from "@/lib/manga/search-view";
import { unifiedMangaWorks, type MangaWorkSort } from "@/lib/manga/unified-work";
import { MangaUnifiedResults, MangaResultControls } from "./search-results";
import { useMangaSourceSettings } from "./source-settings";
import { MangaVerificationNotice } from "./shared";
import { ContentSkeleton } from "../ui/content-skeleton";

export function MangaSearchPage({ base, onStatus, ticket }: { base: string; ticket: string; onStatus: SearchStatusListener }) {
  const params = useSearchParams(), { language } = useLanguage();
  const ui = mangaCopy[language], copy = mangaUnifiedCopy[language];
  const settings = useMangaSourceSettings();
  const context = { ...siteMangaSearchContext(new URLSearchParams(params.toString()), language, settings.sources), pages: {} };
  const signature = searchContextParams(context);
  const allowed = settings.loaded && ["default", "saved"].includes(settings.global.policyState) && context.providers.length > 0;
  const [snapshot, setSnapshot] = useState<{ signature: string; results: Partial<Record<ProviderId, SourceSearchResult>> }>();
  const controller = useRef<MangaSearchController | null>(null);
  const restoredPosition = useRef<string | null>(null);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    const control = new MangaSearchController(mangaBrowserRuntime().client, results => {
      if (active) setSnapshot({ signature, results });
    }, true, ticket);
    controller.current = control;
    const timer = window.setTimeout(() => { void control.start(parseSearchContext(new URLSearchParams(signature))); }, 0);
    return () => { window.clearTimeout(timer); active = false; control.cancel(); controller.current = null; };
  }, [allowed, signature, ticket]);
  const results = allowed && snapshot?.signature === signature ? snapshot.results : undefined;
  const sort: MangaWorkSort = params.get("resultSort") === "title" ? "title" : params.get("resultSort") === "updated" ? "updated" : "relevance";
  const prepared = useMemo(() => prepareMangaSearchResults(results ?? {}), [results]);
  const works = unifiedMangaWorks(prepared, context.keyword, sort, settings.sources.map(source => source.id));
  const responses = Object.values(results ?? {});
  const busy = !settings.loaded || (allowed && (!results || responses.some(result => result.state === "loading")));
  const gatewayError = responses.find(result => isMangaGatewayError(result.error))?.error;
  const challenged = !!settings.challengeStatus || responses.some(result => result.error?.code === "CLOUDFLARE_CHALLENGE");
  const failed = responses.length > 0 && responses.every(result => !!result.error || result.state === "cancelled");
  const cancelled = failed && responses.every(result => result.state === "cancelled");
  const emptyMessage = settings.global.policyState === "invalid" ? mangaSourceCopy[language].configInvalid
    : settings.global.policyState === "unavailable" ? mangaSourceCopy[language].configUnavailable
    : !allowed ? copy.unavailable : cancelled ? ui.cancelled : failed ? ui.failed : copy.empty;
  const found = works.length > 0;
  useEffect(() => onStatus(busy, found), [busy, found, onStatus]);
  useEffect(() => {
    if (busy || restoredPosition.current === signature || !works.length) return;
    const saved = browsePosition(searchBrowseKey(base, signature));
    const work = saved && works.find(work => work.items.some(item => item.providerId === saved.providerId && item.itemId === saved.itemId && item.sourceId === saved.sourceId));
    if (!work) return;
    const frame = requestAnimationFrame(() => {
      restoredPosition.current = signature;
      if (!document.activeElement?.closest(".home-search-form, [role=dialog]")) document.getElementById(cardElementId(work.primary))?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [base, busy, signature, works]);
  const resultContext = new URLSearchParams(searchContextParams(context, language));
  if (sort !== "relevance") resultContext.set("resultSort", sort);

  return <section className="manga-shell manga-home-results home-results">
    <header className="manga-section-heading manga-home-toolbar"><h2>{siteCopy[language].results}</h2>
      {busy && results && <button className="manga-button" type="button" onClick={() => controller.current?.cancel()}><X size={16} aria-hidden="true" />{ui.cancel}</button>}
    </header>
    {challenged ? <MangaVerificationNotice /> : gatewayError && <p role="alert" className="manga-error" data-error-code={gatewayError.code}>{mangaErrorText(gatewayError, language)}</p>}
    {(found || !busy && allowed && !challenged && !gatewayError && !failed) && <MangaResultControls count={works.length} sort={sort} change={next => {
      const query = new URLSearchParams(params.toString());
      if (next === "relevance") query.delete("resultSort"); else query.set("resultSort", next);
      window.history.replaceState(null, "", mangaHomeHref(query));
    }} />}
    {found && <MangaUnifiedResults works={works} base={base} context={resultContext.toString()} />}
    {busy && <ContentSkeleton shape="manga" label={ui.loading} count={found ? 2 : 6} />}
    {!busy && !found && !challenged && !gatewayError && <p role="status" className="manga-unified-empty">{emptyMessage}</p>}
  </section>;
}

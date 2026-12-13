"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import CloudResults, { type HomeClientProps } from "./home-client";
import NovelResults from "./novels/home";
import { MangaSearchPage } from "./manga/search-page";
import { homeSearchType, homeSearchTypeHref, type HomeSearchType } from "@/lib/home-search";
import { useLanguage } from "@/lib/i18n";
import { mangaCopy } from "@/lib/manga-i18n";
import { mangaLibraryCopy } from "@/lib/manga-library-i18n";
import { LIBRARY_LIMITS } from "@/lib/manga/library-storage";
import { validLocalId } from "@/lib/manga/reader-storage";
import { novelCopy } from "@/lib/novels/copy";
import type { PublicNovelConfig } from "@/lib/novels/settings";
import { useNovelResource } from "./novels/remote";
import { ContentSkeleton } from "./ui/content-skeleton";
import { Navbar } from "./navbar";
import { Hero } from "./hero";
import { HomeSearchForm } from "./home-search-form";
import { HomeShowcase } from "./home-showcase";
import { About } from "./about";
import { HomeWordmark } from "./home-wordmark";
import { Footer } from "./footer";

interface Props { mangaPath: string; novelPath: string; runtimeConfig: HomeClientProps["runtimeConfig"] }
export default function UnifiedHomeClient({ mangaPath, novelPath, runtimeConfig }: Props) {
  const params = useSearchParams(), { language } = useLanguage();
  const type = homeSearchType(params.get("type")), routed = params.get("q") ?? "", keyword = routed.trim();
  const submitted = !!keyword && params.get("draft") !== "1" && (type !== "cloud" || params.get("auto") === "1");
  const route = JSON.stringify([type, routed, submitted]);
  const [draft, setDraft] = useState({ route, type, keyword: routed });
  const [attempt, setAttempt] = useState(0);
  const [validation, setValidation] = useState("");
  const [phase, setPhase] = useState<"hero" | "closing" | "compact">("hero");
  const [status, setStatus] = useState({ key: "", busy: false });
  const [skipAi, setSkipAi] = useState(false), suggestion = useRef("");
  const restoreFocus = useRef(false);
  const homeRef = useRef<HTMLDivElement>(null);
  if (draft.route !== route) {
    setDraft({ route, type, keyword: routed }); setValidation("");
    if (!submitted) setPhase("hero");
  }
  const runKey = JSON.stringify([route, language, attempt]);
  const onStatus = useCallback((busy: boolean, found: boolean) => {
    setStatus({ key: runKey, busy });
    if (found) setPhase(previous => previous === "hero" ? "closing" : previous);
  }, [runKey, setPhase, setStatus]);
  const novel = novelCopy[language];
  const config = useNovelResource<PublicNovelConfig>(draft.type === "novel" || submitted && type === "novel" ? "/api/novels/config" : null);
  const novelUnavailable = config.status === "disabled" || config.status === "ready" && !config.value.enabled;
  const busy = submitted && draft.type === type && draft.keyword.trim() === keyword
    && (type !== "novel" || config.status === "loading" || config.status === "ready" && config.value.enabled)
    && (status.key !== runKey || status.busy);

  const changeType = (next: HomeSearchType) => {
    setValidation("");
    if (submitted) setDraft({ ...draft, type: next });
    else window.history.pushState(null, "", homeSearchTypeHref(next, draft.keyword, language));
  };
  const chooseFromShowcase = (next: HomeSearchType) => {
    if (next !== draft.type) changeType(next);
    const input = document.querySelector<HTMLInputElement>("#search-anchor-inline input[type=search]");
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({
      block: "center",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const q = draft.keyword.trim();
    if (!q) { setValidation(mangaCopy[language].required); return; }
    if (draft.type === "manga" && (!validLocalId(q) || q.length > LIBRARY_LIMITS.keyword || /[\u0000-\u001f\u007f]/.test(draft.keyword))) {
      setValidation(mangaLibraryCopy[language].invalidQuery); return;
    }
    const query = new URLSearchParams({ type: draft.type, q, lang: language });
    if (draft.type === "cloud") query.set("auto", "1");
    if (draft.type === "manga") {
      query.set("contentLanguage", language);
      if (type === "manga" && params.get("resultSort")) query.set("resultSort", params.get("resultSort")!);
    }
    setValidation(""); setSkipAi(draft.type === "cloud" && suggestion.current === q); suggestion.current = "";
    if (submitted && type === draft.type && keyword === q) setAttempt(n => n + 1);
    else window.history.pushState(null, "", `/?${query}`);
  };
  useLayoutEffect(() => {
    if (phase === "compact" && restoreFocus.current) {
      document.querySelector<HTMLInputElement>(".site-header-search input[type=search]")?.focus({ preventScroll: true });
      restoreFocus.current = false;
    }
  }, [phase]);
  useEffect(() => {
    const home = homeRef.current;
    if (!home) return;

    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia(home);
    media.add("(prefers-reduced-motion: no-preference)", () => {
      for (const section of home.querySelectorAll<HTMLElement>("[data-home-reveal]")) {
        gsap.from(section, {
          y: 24,
          opacity: 0.7,
          duration: 0.58,
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: { trigger: section, start: "top 94%", once: true },
        });
      }

      let frame = 0;
      const layout = new ResizeObserver(() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => ScrollTrigger.refresh());
      });
      layout.observe(home);
      return () => { layout.disconnect(); cancelAnimationFrame(frame); };
    });
    return () => media.revert();
  }, []);
  const feedback = validation || (draft.type === "novel" && novelUnavailable ? novel.disabled : "");
  const form = <HomeSearchForm type={draft.type} changeType={changeType} keyword={draft.keyword} loading={busy}
    change={value => { setDraft({ ...draft, keyword: value }); setValidation(""); }} submit={submit} inputId={draft.type === "manga" ? "manga-keyword" : "home-keyword"}
    submitDisabled={draft.type === "novel" && (novelUnavailable || config.status === "error" || draft.keyword.trim().length > 200)}
    invalid={!!validation} descriptionId={feedback || draft.type === "novel" && config.status === "error" ? "home-feedback" : undefined}>
    {feedback && <p className="home-form-feedback" id="home-feedback" role="status">{feedback}</p>}
    {draft.type === "novel" && config.status === "error" && <p className="home-form-feedback" id="home-feedback" role="alert">{novel.error} <button type="button" onClick={config.retry}>{novel.retry}</button></p>}
  </HomeSearchForm>;

  return <div className="search-home" data-search-phase={phase} ref={homeRef}>
    <Navbar search={phase === "compact" ? form : undefined} />
    <main>
      {phase !== "compact" && <div className="home-stage" onAnimationEnd={event => {
        if (phase !== "closing" || event.target !== event.currentTarget) return;
        restoreFocus.current = !!document.activeElement?.closest(".home-search-form");
        setPhase("compact");
      }}><div className="home-stage-inner"><Hero>{form}</Hero></div></div>}
      {submitted && (type === "cloud" ? <CloudResults key={runKey} keyword={keyword} runtimeConfig={runtimeConfig} skipAi={skipAi} onStatus={onStatus}
        onSuggestion={value => { suggestion.current = value; setDraft({ route, type: "cloud", keyword: value }); }} />
        : type === "manga" ? <MangaSearchPage key={runKey} base={mangaPath} onStatus={onStatus} />
        : config.status === "ready" && config.value.enabled ? <NovelResults key={runKey} base={novelPath} keyword={keyword} onStatus={onStatus} />
        : config.status === "loading" ? <section className="novel-panel"><ContentSkeleton shape="novel" label={novel.loading} /></section> : null)}
      <HomeShowcase mangaPath={mangaPath} onChoose={chooseFromShowcase} />
      <About />
      <HomeWordmark />
    </main>
    <Footer />
  </div>;
}

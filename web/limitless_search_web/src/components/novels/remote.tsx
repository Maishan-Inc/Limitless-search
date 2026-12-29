"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useLanguage } from "@/lib/i18n";
import { CloudflareChallengeError, fetchSiteApi, siteChallengeText } from "@/lib/site-api";
import { novelCopy } from "@/lib/novels/copy";
import { ContentSkeleton } from "../ui/content-skeleton";

type NovelUrl = `/api/novels/${string}`;
type Reply<T> = { status: "ready"; value: T } | { status: "error" | "disabled"; challenge?: boolean };
export function useNovelResource<T>(url: NovelUrl | null, ticket?: string) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ url: string; version: number; reply: Reply<T> }>();
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    const publish = (reply: Reply<T>) => {
      if (!controller.signal.aborted) setResult({ url, version, reply });
    };
    const load = async () => {
      const response = await fetchSiteApi(url, {
        ...(ticket ? { headers: { "X-Search-Ticket": ticket } } : {}),
        signal: controller.signal,
      });
      if (response.ok) { publish({ status: "ready", value: await response.json() }); return; }
      const disabled = response.status === 403 && (await response.json()).error === "novel_channel_disabled";
      publish({ status: disabled ? "disabled" : "error" });
    };
    // Defer the single-use search request until after Strict Mode's mount cleanup.
    const timer = window.setTimeout(() => { void load().catch(error => publish({ status: "error", challenge: error instanceof CloudflareChallengeError })); }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [url, version, ticket]);
  const reply = result && result.url === url && result.version === version ? result.reply : { status: "loading" as const };
  const { language } = useLanguage();
  const challenge = reply.status === "error" && reply.challenge;
  return { ...reply, errorMessage: challenge ? siteChallengeText[language] : novelCopy[language].error,
    retry: () => challenge ? window.location.reload() : setVersion(v => v + 1) };
}

export function Remote<T>({ url, children, fallback, shape = "text" }: { url: NovelUrl; fallback?: ReactNode; shape?: "text" | "detail"; children: (value: T) => ReactNode }) {
  const copy = novelCopy[useLanguage().language], result = useNovelResource<T>(url);
  if (result.status === "ready") return children(result.value);
  return <div className="novel-feedback">{fallback}
    {result.status === "loading" ? <ContentSkeleton shape={shape} label={copy.loading} /> : result.status === "disabled" ? <p role="status">{copy.disabled}</p>
      : <p role="alert">{result.errorMessage} <button className="novel-link" onClick={result.retry}>{copy.retry}</button></p>}
  </div>;
}

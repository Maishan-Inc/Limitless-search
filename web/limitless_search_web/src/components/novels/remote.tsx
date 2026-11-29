"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useLanguage } from "@/lib/i18n";
import { novelCopy } from "@/lib/novels/copy";
import { ContentSkeleton } from "../ui/content-skeleton";

type Reply<T> = { status: "ready"; value: T } | { status: "error" | "disabled" };
export function useNovelResource<T>(url: string | null) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ url: string; version: number; reply: Reply<T> }>();
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    const publish = (reply: Reply<T>) => {
      if (!controller.signal.aborted) setResult({ url, version, reply });
    };
    (async () => {
      const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
      if (response.ok) { publish({ status: "ready", value: await response.json() }); return; }
      const disabled = response.status === 403 && (await response.json()).error === "novel_channel_disabled";
      publish({ status: disabled ? "disabled" : "error" });
    })().catch(() => publish({ status: "error" }));
    return () => controller.abort();
  }, [url, version]);
  const reply = result && result.url === url && result.version === version ? result.reply : { status: "loading" as const };
  return { ...reply, retry: () => setVersion(v => v + 1) };
}

export function Remote<T>({ url, children, fallback, shape = "text" }: { url: string; fallback?: ReactNode; shape?: "text" | "detail"; children: (value: T) => ReactNode }) {
  const copy = novelCopy[useLanguage().language], result = useNovelResource<T>(url);
  if (result.status === "ready") return children(result.value);
  return <div className="novel-feedback">{fallback}
    {result.status === "loading" ? <ContentSkeleton shape={shape} label={copy.loading} /> : result.status === "disabled" ? <p role="status">{copy.disabled}</p>
      : <p role="alert">{copy.error} <button className="novel-link" onClick={result.retry}>{copy.retry}</button></p>}
  </div>;
}

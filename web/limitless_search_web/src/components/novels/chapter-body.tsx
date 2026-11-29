"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ContentSkeleton } from "../ui/content-skeleton";
import { fontUrl, type NovelChapter } from "@/lib/novels/types";
import { useLanguage } from "@/lib/i18n";
import { novelCopy } from "@/lib/novels/copy";

export function ChapterBody({ chapter, children }: { chapter: NovelChapter; children: (fontFamily?: string) => ReactNode }) {
  const copy = novelCopy[useLanguage().language];
  const [status, setStatus] = useState<"ready" | "failed">();
  const [attempt, setAttempt] = useState(0);
  const family = `Fanqie-${chapter.font}`;
  useEffect(() => {
    if (!chapter.font) return;
    let active = true;
    const face = new FontFace(family, `url("${fontUrl(chapter.font)}")`);
    face.load().then(() => {
      if (active) { document.fonts.add(face); setStatus("ready"); }
    }).catch(() => { if (active) setStatus("failed"); });
    return () => { active = false; document.fonts.delete(face); };
  }, [chapter.font, family, attempt]);
  if (chapter.font && status !== "ready") return <div role="status" className="novel-reader-message">
    {status === "failed" ? <>{copy.error} <button className="novel-link" onClick={() => { setStatus(undefined); setAttempt(v => v + 1); }}>{copy.retry}</button></> : <ContentSkeleton label={copy.loading} />}
  </div>;
  return children(chapter.font ? `"${family}", serif` : undefined);
}

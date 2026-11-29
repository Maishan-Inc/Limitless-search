"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { useLanguage } from "@/lib/i18n";
import { novelCopy } from "@/lib/novels/copy";
import { novelHref } from "@/lib/novels/routes";
import type { Novel } from "@/lib/novels/types";
import { NovelDetail } from "./detail";
import { NovelReader } from "./reader";
import { Remote } from "./remote";
import "./novels.css";

export function NovelPages({ base, bookId, chapterId }: { base: string; bookId: string; chapterId?: string }) {
  const { language } = useLanguage();
  const copy = novelCopy[language];
  const params = useSearchParams();
  const context = { lang: language, q: params.get("q") ?? "" };
  const back = novelHref(base, context);
  const detail = (focus: string) => novelHref(base, { ...context, focus }, bookId);
  const chapterHref = (id: string) => novelHref(base, context, bookId, id);
  const fallback = <Link className="manga-back" href={chapterId ? detail(chapterId) : back}><ArrowLeft size={16} aria-hidden="true" />{chapterId ? copy.detail : copy.back}</Link>;
  return <>
    {!chapterId && <Navbar />}
    <main className={chapterId ? "manga-shell manga-reader-shell" : "manga-shell manga-detail-shell"}>
      <Remote<Novel> url={`/api/novels/book?id=${bookId}`} fallback={fallback} shape={chapterId ? "text" : "detail"}>{book => chapterId
        ? <NovelReader key={chapterId} book={book} chapterId={chapterId} detailHref={detail} chapterHref={chapterHref} />
        : <NovelDetail key={bookId} book={book} back={back} focus={params.get("focus") ?? undefined} chapterHref={chapterHref} />}
      </Remote>
    </main>
    {!chapterId && <Footer />}
  </>;
}

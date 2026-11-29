import { attr, document, first, text, hasClass } from "./html";
import type { ChapterIdentity, ChapterImages } from "../types";

/** Empty requires an explicit source message inside a known reader container. */
export function explicitEmptyChapter(body: string, chapter: ChapterIdentity): ChapterImages | undefined {
  const root = document(body, chapter.providerId, "chapterImages");
  const scope = first(root, n => ["barChapter", "images"].includes(attr(n, "id")) || hasClass(n, "manga-page") || hasClass(n, "manga-read"));
  if (!scope || !/本章暂无图片|本章暫無圖片|本章暂无内容|本章暫無內容|暂无漫画图片|暫無漫畫圖片/.test(text(scope))) return;
  if (first(scope, n => !!attr(n, "data-src") || !!attr(n, "data-original") || !!attr(n, "src"))) return;
  return { ...chapter, images: [], expectedPages: 0, missingPageIndices: [], completeness: "complete", resolvedAt: new Date().toISOString() };
}

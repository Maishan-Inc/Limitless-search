import { pathsOverlap } from "../manga/routes";
import { numericId } from "./http";

export function novelBasePath(adminPath: string) {
  return pathsOverlap("/novels", adminPath) ? "/fanqie" : "/novels";
}

export function parseNovelRoute([book, read, chapter, ...extra]: string[]) {
  if (!book || !numericId.test(book)) return null;
  if (read === undefined) return { book };
  if (read === "read" && numericId.test(chapter ?? "") && !extra.length) return { book, chapter };
  return null;
}

export function novelHref(base: string, context: { lang?: string; q?: string; focus?: string }, book?: string, chapter?: string) {
  const query = new URLSearchParams();
  if (!book) query.set("type", "novel");
  if (context.lang) query.set("lang", context.lang);
  if (context.q) query.set("q", context.q);
  if (book && !chapter && context.focus) query.set("focus", context.focus);
  const path = book ? base + "/" + encodeURIComponent(book) + (chapter ? "/read/" + encodeURIComponent(chapter) : "") : "/";
  return query.size ? path + "?" + query : path;
}

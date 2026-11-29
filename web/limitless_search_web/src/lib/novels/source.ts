import { parse } from "parse5";
import { attr, findAll, first, hasClass, tag, text } from "../manga/providers/html";
import type { CatalogEntry, Novel, NovelChapter, NovelSummary } from "./types";
import type { FullTextConnection } from "./settings";

import { numericId, readSource as read, record, SourceError, string, validId } from "./http";
import { fullTextConfigured, getFullChapters } from "./fulltext";
export { SourceError } from "./http";
export { fullTextConfigured, getFullChapters } from "./fulltext";

const official = "https://fanqienovel.com";
const fontId = /^[a-f0-9]{10,64}$/;

function state(html: string) {
  // The public page assigns a JSON object on a single line inside a script.
  const json = /window\.__INITIAL_STATE__\s*=\s*(\{[^\n\r]*\})\s*;?[ \t]*(?:\r?\n|<\/script>)/.exec(html)?.[1];
  if (!json) throw new SourceError(502);
  return record(JSON.parse(json));
}

function hasWebAccessFlag(row: Record<string, unknown>) {
  return (row.needPay === 0 || row.needPay === "0") && typeof row.isChapterLock === "boolean";
}

export function parseBook(html: string, id: string): Novel {
  const book = record(state(html).page);
  if (book.bookId !== id || !string(book.bookName)) throw new SourceError(404);
  if (!Array.isArray(book.chapterListWithVolume)) throw new SourceError(502);
  const chapters: CatalogEntry[] = [];
  const seen = new Set<string>();
  for (const volume of book.chapterListWithVolume) {
    if (!Array.isArray(volume)) throw new SourceError(502);
    for (const value of volume) {
      const row = record(value);
      const chapterId = string(row.itemId);
      if (!numericId.test(chapterId) || !string(row.title)) throw new SourceError(502);
      if (seen.has(chapterId)) continue;
      seen.add(chapterId);
      chapters.push({ id: chapterId, title: string(row.title), volume: string(row.volume_name), available: hasWebAccessFlag(row), excerptOnly: row.isChapterLock === true });
    }
  }
  const cover = string(book.thumbUrl);
  return { id, title: string(book.bookName), author: string(book.authorName) || string(book.author),
    cover: /^https:\/\//.test(cover) ? cover : "", description: string(book.abstract), chapters };
}

export function parseChapter(html: string, book: string, id: string): NovelChapter {
  const data = state(html);
  const chapter = record(record(data.reader).chapterData);
  if (chapter.bookId !== book || chapter.itemId !== id) throw new SourceError(404);
  if (!hasWebAccessFlag(chapter)) throw new SourceError(403);
  const document = parse(html);
  const excerpt = Boolean(first(document, n => hasClass(n, "muye-to-vip") || hasClass(n, "muye-to-fanqie")));
  if (chapter.isChapterLock && !excerpt) throw new SourceError(403);
  const body = first(document, n => hasClass(n, "muye-reader-content"));
  if (!body) throw new SourceError(502);
  const paragraphs = findAll(body, n => tag(n) === "p").map(n => text(n)).filter(Boolean);
  if (!paragraphs.length) throw new SourceError(422);
  let font: string | null = null;
  if (paragraphs.some(p => /[\uE000-\uF8FF]/u.test(p))) {
    const box = first(document, n => hasClass(n, "muye-reader-box"));
    const family = box && attr(box, "class").split(/\s+/).find(c => c.startsWith("font-"))?.slice(5);
    const regular = string(record(data.common).css).match(/@font-face\s*\{[^}]+\}/g)?.find(rule =>
      /font-weight:\s*400\b/.test(rule) && rule.match(/font-family:\s*([\w-]+)/)?.[1] === family);
    font = regular?.match(/https:\/\/lf\d+-awef\.bytetos\.com\/obj\/awesome-font\/c\/([a-f0-9]{10,64})\.woff2\b/)?.[1] ?? null;
    if (!font) throw new SourceError(502);
  }
  return { id, title: string(chapter.title), paragraphs, font, excerpt };
}

export async function getBook(id: string, signal: AbortSignal) {
  const html = await read(`${official}/page/${validId(id)}`, 12_000_000, signal);
  return parseBook(html.toString("utf8"), id);
}

export async function getChapter(book: string, id: string, signal: AbortSignal, connection?: FullTextConnection | null) {
  validId(book);
  validId(id);
  if (fullTextConfigured(connection)) {
    const chapter = (await getFullChapters(book, [id], signal, connection)).get(id);
    if (chapter) return chapter;
    // Missing API chapters remain explicit official excerpts, never fake full text.
  }
  const html = await read(`${official}/reader/${id}`, 2_000_000, signal);
  return parseChapter(html.toString("utf8"), book, id);
}

export async function getFont(id: string, signal: AbortSignal) {
  if (!fontId.test(id)) throw new SourceError(400);
  const bytes = await read(`https://lf6-awef.bytetos.com/obj/awesome-font/c/${id}.woff2`, 2_000_000, signal);
  if (bytes.toString("ascii", 0, 4) !== "wOF2") throw new SourceError(502);
  return new Uint8Array(bytes);
}

export function parseSearchResponse(value: unknown): NovelSummary[] {
  const root = record(value);
  const data = record(root.data);
  if (root.code !== 0 || !Array.isArray(data.ret_data)) throw new SourceError(502);
  const books: NovelSummary[] = [];
  const seen = new Set<string>();
  for (const item of data.ret_data) {
    const row = record(item);
    // The endpoint also returns audio and short-video editions of the same book.
    if (row.genre !== undefined && row.genre !== "0" && row.genre !== 0) continue;
    const id = string(row.book_id), title = string(row.title);
    if (!numericId.test(id) || !title || seen.has(id)) continue;
    seen.add(id);
    // The search API's legacy CDN rejects browser image requests; keep the image
    // path on the working novel CDN without fetching every result's catalog.
    const cover = string(row.thumb_url).replace(/^https:\/\/p6-tt\.bytecdn\.cn\//, "https://p6-novel.byteimg.com/");
    books.push({ id, title, author: string(row.author), description: string(row.abstract), cover: /^https:\/\//.test(cover) ? cover : "" });
    if (books.length === 20) break;
  }
  return books;
}

export async function searchBooks(query: string, signal: AbortSignal): Promise<NovelSummary[]> {
  query = query.trim();
  if (!query || query.length > 200) throw new SourceError(400);
  signal.throwIfAborted();
  const officialLink = /^https?:\/\/fanqienovel\.com\/page\/(\d{10,20})\/?(?:[?#].*)?$/.exec(query);
  let ids: string[];
  if (numericId.test(query) || officialLink) {
    ids = [officialLink?.[1] ?? query];
  } else {
    try {
      const url = new URL("https://novel.snssdk.com/api/novel/channel/homepage/search/search/v1/");
      url.search = new URLSearchParams({ device_platform: "android", parent_enterfrom: "novel_channel_search.tab.", offset: "0", aid: "1967", q: query }).toString();
      const response = await read(url.href, 1_000_000, signal, { timeout: 8_000 });
      return parseSearchResponse(JSON.parse(response.toString("utf8")));
    } catch {
      signal.throwIfAborted();
    }
    const url = new URL("https://cn.bing.com/search");
    url.search = new URLSearchParams({ format: "rss", q: `site:fanqienovel.com/page/ ${query}` }).toString();
    const rss = (await read(url.href, 400_000, signal)).toString("utf8");
    if (!/<rss\b/i.test(rss) || !/<\/channel>/i.test(rss)) throw new SourceError(502);
    ids = [...new Set(Array.from(rss.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi), item =>
      /<link>\s*https?:\/\/fanqienovel\.com\/page\/(\d{10,20})\/?(?:[?#][^<]*)?\s*<\/link>/i.exec(item[1])?.[1]
    ).filter((id): id is string => Boolean(id)))].slice(0, 8);
  }
  const books: NovelSummary[] = [];
  let failed = false;
  for (let index = 0; index < ids.length; index += 2) {
    const batch = await Promise.allSettled(ids.slice(index, index + 2).map(id => getBook(id, signal)));
    signal.throwIfAborted();
    for (const result of batch) {
      if (result.status === "fulfilled") {
        const { id, title, author, cover, description } = result.value;
        books.push({ id, title, author, cover, description });
      } else if (!(result.reason instanceof SourceError && result.reason.status === 404)) failed = true;
    }
  }
  if (failed && !books.length) throw new SourceError(502);
  return books;
}

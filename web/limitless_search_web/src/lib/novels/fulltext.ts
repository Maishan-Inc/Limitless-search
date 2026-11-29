import { parseFragment, type DefaultTreeAdapterMap } from "parse5";
import { numericId, readSource, record, SourceError, string, validId } from "./http";
import type { NovelChapter } from "./types";
import { validFullTextUrl, type FullTextConnection } from "./settings";

// This is a server-side connection to an operator-selected fanqie-lite-api
// service. No public third-party relay, credentials or device pool is bundled.
function configuration(connection?: FullTextConnection | null) {
  const value = (connection === undefined ? process.env.NOVEL_FULLTEXT_API_URL : connection?.url)?.trim();
  if (!value) return null;
  if (!validFullTextUrl(value)) throw new SourceError(503);
  const url = new URL(value);
  url.pathname = url.pathname.replace(/\/$/, "") + "/";
  const rawToken = (connection === undefined ? process.env.NOVEL_FULLTEXT_API_TOKEN : connection?.token) || "";
  if (/[\r\n]/.test(rawToken) || rawToken.length > 8192) throw new SourceError(503);
  const token = rawToken.trim();
  return { url, headers: token ? { Authorization: `Bearer ${token}` } : undefined };
}

export function fullTextConfigured(connection?: FullTextConnection | null) { return configuration(connection) !== null; }

function paragraphs(content: string) {
  const blocks: string[] = [];
  function walk(node: DefaultTreeAdapterMap["node"]) {
    if ("tagName" in node && ["script", "style", "iframe", "noscript"].includes(node.tagName)) return;
    if ("value" in node) { blocks.push(node.value); return; }
    const block = "tagName" in node && ["p", "div", "br", "section", "h1", "h2", "h3"].includes(node.tagName);
    if (block) blocks.push("\n");
    if ("childNodes" in node) for (const child of node.childNodes) walk(child);
    if (block) blocks.push("\n");
  }
  if (/<\/?[a-z][^>]*>/i.test(content)) walk(parseFragment(content));
  else blocks.push(content);
  return blocks.join("").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
}

export function parseFullChapters(value: unknown, book: string, ids: string[]): Map<string, NovelChapter> {
  validId(book);
  for (const id of ids) validId(id);
  const root = record(value);
  if (root.code !== 0) throw new SourceError(root.code === 403 ? 403 : 502);
  const data = record(root.data);
  // IDs stay strings: a 19-digit Fanqie ID cannot round-trip through Number.
  if (data.book_id !== undefined && data.book_id !== book) throw new SourceError(502);
  const items = record(data.item_infos);
  const result = new Map<string, NovelChapter>();
  for (const id of ids) {
    if (!numericId.test(id)) throw new SourceError(400);
    const row = record(items[id]);
    if (!Object.keys(row).length) continue;
    if (row.code !== undefined && row.code !== 0) continue;
    const metadata = record(row.novel_data);
    if ((row.item_id !== undefined && row.item_id !== id) || (row.book_id !== undefined && row.book_id !== book) ||
        (metadata.item_id !== undefined && metadata.item_id !== id) || (metadata.book_id !== undefined && metadata.book_id !== book)) throw new SourceError(502);
    if (row.needPay !== undefined && row.needPay !== 0 && row.needPay !== "0") continue;
    // Top-level titles can be promotional headlines; novel_data retains the
    // canonical chapter title used by the official catalog.
    const title = string(metadata.title) || string(row.title);
    const content = string(row.content);
    if (!title || !content || /[\uE000-\uF8FF]/u.test(content) || /^[A-Za-z0-9+/=\r\n]{100,}$/.test(content)) continue;
    const lines = paragraphs(content);
    if (lines[0] === title || lines[0] === string(row.title)) lines.shift();
    if (!lines.length) continue;
    const excerpt = row.excerpt === true || row.isChapterLock === true || row.is_full_content === false;
    result.set(id, { id, title, paragraphs: lines, font: null, excerpt });
  }
  return result;
}

export async function getFullChapters(book: string, ids: string[], signal: AbortSignal, connection?: FullTextConnection | null) {
  validId(book);
  if (!ids.length || ids.length > 20 || new Set(ids).size !== ids.length) throw new SourceError(400);
  for (const id of ids) validId(id);
  const config = configuration(connection);
  if (!config) throw new SourceError(503);
  const url = new URL("api/v1/chapters/full", config.url);
  url.search = new URLSearchParams({ book_id: book, item_ids: ids.join(",") }).toString();
  const bytes = await readSource(url.href, 8_000_000, signal, { headers: config.headers, timeout: 60_000 });
  let value: unknown;
  try { value = JSON.parse(bytes.toString("utf8")); } catch { throw new SourceError(502); }
  return parseFullChapters(value, book, ids);
}

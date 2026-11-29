import { MangaRequestError } from "../errors";
import type { MangaItem, SearchPage, SearchRequest } from "../types";
import { attr, children, document, first, hasClass, tag, text } from "./html";
import { cardCover, optionalAuthors, singleSearchPage, sourceLink } from "./search-utils";

const ORIGIN = "https://tonarinoyj.jp";
/** GigaViewer embeds the stable series ID in the series thumbnail, separately from episodes. */
export function tonariSeriesId(card: Parameters<typeof cardCover>[0]): string | undefined {
  const explicit = attr(card, "data-series-id");
  if (/^[1-9]\d{0,24}$/.test(explicit)) return explicit;
  const cover = cardCover(card, ORIGIN);
  if (!cover) return;
  try { return decodeURIComponent(cover).match(/\/series-thumbnail\/([1-9]\d{0,24})-/)?.[1]; } catch { return; }
}
export function parseTonariSearch(body: string, request: SearchRequest): SearchPage {
  const root = document(body, "tonarinoyj", "search");
  const container = first(root, n => hasClass(n, "search-container"));
  const scope = container && first(container, n => tag(n) === "section");
  const input = container && first(container, n => tag(n) === "input" && attr(n, "name") === "q");
  if (!scope || !input || attr(input, "value") !== request.keyword.trim()) throw new MangaRequestError("tonarinoyj", "search", "PARSE_FAILED");
  const empty = first(scope, n => hasClass(n, "list-empty"));
  // The real no-match search document is served with HTTP 404. A generic 404 is never empty.
  if (empty && text(empty).includes(request.keyword.trim()) && /作品が見つかりませんでした/.test(text(empty))) return singleSearchPage("tonarinoyj", request, []);
  const list = first(scope, n => tag(n) === "ul" && hasClass(n, "series-list"));
  if (!list) throw new MangaRequestError("tonarinoyj", "search", "PARSE_FAILED");
  const items = children(list).filter(n => tag(n) === "li").map(card => {
    const firstEpisode = first(card, n => tag(n) === "a" && hasClass(n, "main-link"));
    const sourceUrl = firstEpisode && sourceLink(attr(firstEpisode, "href"), ORIGIN);
    const episodeId = sourceUrl && new URL(sourceUrl).pathname.match(/^\/episode\/([1-9]\d+)$/)?.[1];
    const title = text(first(card, n => hasClass(n, "series-title")));
    const seriesId = tonariSeriesId(card);
    if (!sourceUrl || !episodeId || !title) throw new MangaRequestError("tonarinoyj", "search", "PARSE_FAILED");
    return { providerId: "tonarinoyj", contentLanguage: "ja", itemId: seriesId ? `series:${seriesId}` : `first-episode:${episodeId}`, ...(seriesId ? { sourceId: seriesId } : {}), title, sourceUrl, ...(cardCover(card, ORIGIN) ? { coverUrl: cardCover(card, ORIGIN) } : {}), ...optionalAuthors(text(first(card, n => hasClass(n, "author")))) } satisfies MangaItem;
  });
  if (!items.length) throw new MangaRequestError("tonarinoyj", "search", "PARSE_FAILED");
  return singleSearchPage("tonarinoyj", request, items);
}

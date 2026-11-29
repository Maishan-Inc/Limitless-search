import { MangaRequestError } from "../errors";
import type { MangaItem, SearchPage, SearchRequest } from "../types";
import { attr, children, document, first, hasClass, tag, text } from "./html";
import { cardCover, optionalAuthors, singleSearchPage, sourceLink } from "./search-utils";

const ORIGIN = "https://www.dongmanmanhua.cn";
export function dongmanTitleId(raw: string): string | undefined {
  const link = sourceLink(raw, ORIGIN);
  if (!link) return;
  const url = new URL(link);
  if (url.pathname !== "/episodeList" && !/^\/[^/]+\/[^/]+\/list$/.test(url.pathname)) return;
  const ids = [...url.searchParams.getAll("titleNo"), ...url.searchParams.getAll("title_no")];
  if (!ids.length || new Set(ids).size !== 1) return;
  const id = ids[0];
  return id && /^[1-9]\d{0,14}$/.test(id) ? id : undefined;
}
export function parseDongmanSearch(body: string, request: SearchRequest): SearchPage {
  const root = document(body, "dongman", "search");
  const results = first(root, n => hasClass(n, "card_wrap") && hasClass(n, "search"));
  if (!results) throw new MangaRequestError("dongman", "search", "PARSE_FAILED");
  const empty = first(results, n => hasClass(n, "card_nodata"));
  if (empty && /找不到您想找的/.test(text(empty)) && text(empty).includes(request.keyword.trim())) return singleSearchPage("dongman", request, []);
  const count = text(first(results, n => hasClass(n, "search_result"))).match(/相关搜索结果为\s*(\d+)/)?.[1];
  const list = first(results, n => tag(n) === "ul" && hasClass(n, "card_lst"));
  if (!list || count === undefined) throw new MangaRequestError("dongman", "search", "PARSE_FAILED");
  const items = children(list).filter(n => tag(n) === "li").map(card => {
    const link = first(card, n => tag(n) === "a" && hasClass(n, "card_item"));
    const sourceUrl = link && sourceLink(attr(link, "href"), ORIGIN);
    const itemId = sourceUrl && dongmanTitleId(sourceUrl);
    const title = text(first(card, n => hasClass(n, "subj")));
    const declaredId = attr(card, "data-title-no");
    if (!itemId || !sourceUrl || !title || (declaredId && declaredId !== itemId)) throw new MangaRequestError("dongman", "search", "PARSE_FAILED");
    return { providerId: "dongman", contentLanguage: "zh", itemId, sourceId: itemId, title, sourceUrl, ...(cardCover(card, ORIGIN) ? { coverUrl: cardCover(card, ORIGIN) } : {}), ...optionalAuthors(text(first(card, n => hasClass(n, "author")))) } satisfies MangaItem;
  });
  if (!items.length || Number(count) < items.length) throw new MangaRequestError("dongman", "search", "PARSE_FAILED");
  return singleSearchPage("dongman", request, items, Number(count));
}

import { MangaRequestError } from "../errors";
import { assertSearchLanguage } from "../sources";
import { itemKey, type ContentLanguage, type MangaItem, type ProviderId, type SearchPage, type SearchRequest } from "../types";
import { attr, first, tag, type Node } from "./html";
import { safeUrl } from "./normalize";

export const INDEX_PAGE_SIZE = 24;
export const searchTextKey = (value: string): string => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
export const directSearchMatch = (item: MangaItem, keyword: string): boolean => [item.title, ...(item.authors ?? [])].some(value => searchTextKey(value).includes(searchTextKey(keyword)));
export const optionalAuthors = (value: string): { authors?: readonly string[] } => value.trim() ? { authors: [value.trim()] } : {};
export function sourceLink(raw: string, origin: string): string | undefined {
  const url = safeUrl(raw, origin);
  return url && new URL(url).origin === origin && !new URL(url).hash ? url : undefined;
}
export function cardCover(card: Node, origin: string): string | undefined {
  const image = first(card, n => tag(n) === "img");
  return image ? safeUrl(attr(image, "data-src") || attr(image, "data-original") || attr(image, "src"), origin) : undefined;
}
export function uniqueSearchItems(items: readonly MangaItem[]): MangaItem[] {
  return [...new Map(items.map(item => [itemKey(item), item])).values()];
}
export function singleSearchPage(id: ProviderId, request: SearchRequest, items: readonly MangaItem[], totalItems = items.length): SearchPage {
  const contentLanguage = assertSearchLanguage(id, request);
  if (request.pagination.kind !== "page" || request.pagination.page !== 1 || request.pagination.pageSize !== undefined || Object.keys(request.parameters ?? {}).length) throw new MangaRequestError(id, "search", "INVALID_REQUEST");
  return { providerId: id, contentLanguage, items: uniqueSearchItems(items), match: "source_search", strategy: "source_keyword", pagination: { current: request.pagination, next: null, hasMore: totalItems > items.length ? "unknown" : false, totalItems } };
}
/** A complete verified source index, filtered before deterministic local pagination. */
export function searchMangaIndex(id: ProviderId, language: ContentLanguage, index: readonly MangaItem[], request: SearchRequest): SearchPage {
  if (assertSearchLanguage(id, request) !== language || request.pagination.kind !== "page" || !Number.isSafeInteger(request.pagination.page) || request.pagination.page < 1 || request.pagination.pageSize !== undefined || Object.keys(request.parameters ?? {}).length || !request.keyword.trim()) throw new MangaRequestError(id, "search", "INVALID_REQUEST");
  const keyword = searchTextKey(request.keyword);
  const rank = (item: MangaItem) => {
    const title = searchTextKey(item.title);
    return title === keyword ? 0 : title.startsWith(keyword) ? 1 : title.includes(keyword) ? 2 : 3;
  };
  const items = uniqueSearchItems(index).filter(item => item.contentLanguage === language && directSearchMatch(item, request.keyword)).sort((a, b) => rank(a) - rank(b) || searchTextKey(a.title).localeCompare(searchTextKey(b.title), language) || itemKey(a).localeCompare(itemKey(b)));
  const page = request.pagination.page;
  const offset = (page - 1) * INDEX_PAGE_SIZE;
  const hasMore = offset + INDEX_PAGE_SIZE < items.length;
  return { providerId: id, contentLanguage: language, items: items.slice(offset, offset + INDEX_PAGE_SIZE), match: "source_search", strategy: "catalog_index", pagination: { current: request.pagination, next: hasMore ? { kind: "page", page: page + 1 } : null, hasMore, totalItems: items.length } };
}

import { MangaRequestError } from "./errors";
import { validateSearchPage } from "./client";
import { MANGA_SEARCH_PROTOCOL, nodeSearchPayload } from "./node-protocol";
import { MANGA_SOURCES } from "./sources";
import { SEARCH_ONLY_PROVIDER_IDS, type SearchOnlyProviderId, type SearchPage, type SearchRequest } from "./types";

export const MANGA_SEARCH_RESULT_LIMIT = 512 << 10;
export interface MangaSearchResponse {
  protocol: typeof MANGA_SEARCH_PROTOCOL;
  providerId: SearchOnlyProviderId;
  contentLanguage: NonNullable<SearchRequest["contentLanguage"]>;
  data: SearchPage;
  fetchedAt: string;
}
export const isSearchOnlyProvider = (id: string): id is SearchOnlyProviderId => (SEARCH_ONLY_PROVIDER_IDS as readonly string[]).includes(id);
export function validateMangaSearchResponse(value: unknown, providerId: SearchOnlyProviderId, request: SearchRequest): MangaSearchResponse {
  nodeSearchPayload(providerId, request);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new MangaRequestError(providerId, "search", "PARSE_FAILED");
  const response = value as MangaSearchResponse;
  if (response.protocol !== MANGA_SEARCH_PROTOCOL) throw new MangaRequestError(providerId, "search", "PROTOCOL_MISMATCH");
  const language = request.contentLanguage ?? "zh";
  if (response.providerId !== providerId || response.contentLanguage !== language || typeof response.fetchedAt !== "string" || !Number.isFinite(Date.parse(response.fetchedAt))) throw new MangaRequestError(providerId, "search", "PARSE_FAILED");
  validateSearchPage(response.data, providerId, language);
  const data = response.data, current = data.pagination.current;
  const indexed = providerId === "ganganonline" || providerId === "mangaplus";
  if (!current || current.kind !== request.pagination.kind || current.pageSize !== undefined || data.contentLanguage !== language || data.match !== "source_search" ||
    (current.kind === "page" && request.pagination.kind === "page" && current.page !== request.pagination.page) || (current.kind === "cursor" && request.pagination.kind === "cursor" && current.cursor !== request.pagination.cursor) ||
    (data.warnings?.some(warning => warning.code !== "SEARCH_MATCH_UNVERIFIED")) || data.strategy !== (indexed ? "catalog_index" : "source_keyword") ||
    (data.relatedMatches !== undefined && typeof data.relatedMatches !== "boolean") || data.items.length > (indexed ? 24 : 500)) throw new MangaRequestError(providerId, "search", "PARSE_FAILED");
  const next = data.pagination.next;
  if ((next && data.pagination.hasMore !== true) || (!next && data.pagination.hasMore === true) || (data.pagination.totalItems !== undefined && data.pagination.totalItems < data.items.length)) throw new MangaRequestError(providerId, "search", "PARSE_FAILED");
  if (next) {
    if (next.pageSize !== undefined) throw new MangaRequestError(providerId, "search", "PARSE_FAILED");
    if (next.kind === "cursor") {
      if (providerId !== "ganma" || typeof next.cursor !== "string" || next.cursor.length > 2048 || !/^[A-Za-z\d+/=_-]+$/.test(next.cursor) || (current.kind === "cursor" && next.cursor === current.cursor)) throw new MangaRequestError(providerId, "search", "PARSE_FAILED");
    } else if (!indexed || current.kind !== "page" || next.page !== current.page + 1 || next.page > 1000) throw new MangaRequestError(providerId, "search", "PARSE_FAILED");
  }
  const origin = MANGA_SOURCES.find(source => source.id === providerId)!.origin;
  for (const item of data.items) {
    let url: URL;
    try { url = new URL(item.sourceUrl); } catch { throw new MangaRequestError(providerId, "search", "PARSE_FAILED"); }
    if (item.contentLanguage !== language || url.origin !== origin || url.username || url.password || url.hash || item.itemId.length > 8192 || item.title.length > 500 || (item.summary !== undefined && item.summary.length > 20_000) || (item.sourceId !== undefined && item.sourceId.length > 8192) || (item.authors !== undefined && (item.authors.length > 50 || item.authors.some(author => author.length > 1000)))) throw new MangaRequestError(providerId, "search", "PARSE_FAILED");
    if (item.coverUrl) {
      let cover: URL;
      try { cover = new URL(item.coverUrl); } catch { throw new MangaRequestError(providerId, "search", "PARSE_FAILED"); }
      if (cover.protocol !== "https:" || cover.username || cover.password || cover.hash || item.coverUrl.length > 8192) throw new MangaRequestError(providerId, "search", "PARSE_FAILED");
    }
  }
  // Copy only the search model. No cookies, scripts, or upstream debug fields enter the browser.
  return { protocol: MANGA_SEARCH_PROTOCOL, providerId, contentLanguage: language, fetchedAt: response.fetchedAt, data: { providerId, contentLanguage: language, match: data.match, strategy: data.strategy, items: data.items.map(item => ({ providerId, contentLanguage: language, itemId: item.itemId, title: item.title, sourceUrl: item.sourceUrl, ...(item.coverUrl ? { coverUrl: item.coverUrl } : {}), ...(item.authors ? { authors: [...item.authors] } : {}), ...(item.summary ? { summary: item.summary } : {}), ...(item.sourceId ? { sourceId: item.sourceId } : {}) })), pagination: structuredClone(data.pagination), ...(data.relatedMatches ? { relatedMatches: true } : {}), ...(data.warnings ? { warnings: data.warnings.map(() => new MangaRequestError(providerId, "search", "SEARCH_MATCH_UNVERIFIED").diagnostic) } : {}) } };
}

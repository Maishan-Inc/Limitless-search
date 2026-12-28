import { errorState, MangaRequestError, normalizeError } from "./errors";
import { validateSearchPage } from "./client";
import { mangaCanonicalSearchTitle, mangaSearchFallback, mangaSearchMatcher } from "./unified-work";
import { MANGA_SOURCES, sourceSupportsLanguage } from "./sources";
import { isLanguage } from "../locale";
import { isProviderId } from "./routes";
import { displayMemberKey } from "./search-view";
import type { MangaError, MangaItem, PageRequest, ProviderId, RequestState, SearchPage, SearchRequest } from "./types";

export const MANGA_SEARCH_ALL_PROTOCOL = "limitless-manga-search-all/v1";
export const MANGA_SEARCH_ALL_ENDPOINT = "/api/manga/search-all";
export const MANGA_SEARCH_ALL_RESULT_LIMIT = 8 << 20;
export const MANGA_SEARCH_ALL_TIMEOUT_MS = 90_000;
export interface MangaFullSearchResult {
  providerId: ProviderId;
  keyword: string;
  searchedKeyword: string;
  contentLanguage: NonNullable<SearchRequest["contentLanguage"]>;
  state: RequestState;
  data?: SearchPage;
  error?: MangaError;
  pages: number;
  elapsedMs: number;
}
export interface MangaFullSearchResponse {
  protocol: typeof MANGA_SEARCH_ALL_PROTOCOL;
  result: MangaFullSearchResult;
}
function abortable<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) { abort(); return; }
    signal.addEventListener("abort", abort, { once: true });
    void Promise.resolve().then(() => { signal.throwIfAborted(); return work(); }).then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
export function parseMangaFullSearchRequest(value: unknown): { providerId: ProviderId; request: SearchRequest } {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new MangaRequestError("tuku", "search", "INVALID_REQUEST");
  const payload = value as Record<string, unknown>;
  const id = typeof payload.providerId === "string" && isProviderId(payload.providerId) ? payload.providerId : "tuku";
  if (payload.protocol !== MANGA_SEARCH_ALL_PROTOCOL || payload.providerId !== id || typeof payload.keyword !== "string" || !payload.keyword.trim() || payload.keyword.length > 100 || /[\u0000-\u001f\u007f]/.test(payload.keyword) || !isLanguage(payload.contentLanguage) || !sourceSupportsLanguage(id, payload.contentLanguage) || Object.keys(payload).some(key => !["protocol", "providerId", "keyword", "contentLanguage"].includes(key))) throw new MangaRequestError(id, "search", "INVALID_REQUEST");
  return { providerId: id, request: { keyword: payload.keyword.trim(), contentLanguage: payload.contentLanguage, pagination: { kind: "page", page: 1 } } };
}

function searchQueries(id: ProviderId, keyword: string, language: NonNullable<SearchRequest["contentLanguage"]>): string[] {
  const canonical = mangaCanonicalSearchTitle(keyword, language);
  const fallback = mangaSearchFallback(canonical, language);
  const unique = [...new Set([canonical, keyword.trim(), ...(fallback ? [fallback] : [])])];
  if (id === "dumanwu" && fallback) return [fallback, ...unique.filter(term => term !== fallback && term.length >= 2 && term.length <= 12)];
  return id === "dumanwu" ? unique.filter(term => term.length >= 2 && term.length <= 12) : unique;
}

/** Follow source pagination and retain earlier results if a later page fails. */
export async function collectMangaSearch(id: ProviderId, request: SearchRequest, signal: AbortSignal, search: (request: SearchRequest, signal: AbortSignal) => Promise<SearchPage>, now = Date.now): Promise<MangaFullSearchResult> {
  const started = now(), language = request.contentLanguage ?? "zh";
  let keyword = mangaCanonicalSearchTitle(request.keyword, language), pages = 0, last: SearchPage | undefined, failure: MangaError | undefined;
  const items = new Map<string, MangaItem>(), warnings = new Map<string, MangaError>();
  const queries = searchQueries(id, request.keyword, language), matches = mangaSearchMatcher(request.keyword, language);
  try {
    if (!queries.length) throw new MangaRequestError(id, "search", "INVALID_KEYWORD_LENGTH");
    for (const query of queries) {
      keyword = query;
      let page: PageRequest = { kind: "page", page: 1 };
      const seen = new Set<string>();
      const contentSeen = new Set<string>();
      for (let index = 0; ; index++) {
        signal.throwIfAborted();
        const key = JSON.stringify(page);
        if (seen.has(key) || index >= 1000 || items.size >= 10000) throw new MangaRequestError(id, "search", "UNAVAILABLE");
        seen.add(key);
        const data = await abortable(signal, () => search({ ...request, keyword, pagination: page }, signal));
        signal.throwIfAborted();
        validateSearchPage(data, id, language);
        pages++;
        last = data;
        for (const item of data.items) items.set(displayMemberKey(item), item);
        for (const warning of data.warnings ?? []) warnings.set(warning.code, warning);
        if (!data.pagination.next) break;
        const content = JSON.stringify(data.items.map(displayMemberKey).sort());
        if (contentSeen.has(content)) throw new MangaRequestError(id, "search", "UNAVAILABLE");
        contentSeen.add(content);
        page = data.pagination.next;
      }
      if ([...items.values()].some(matches)) break;
    }
  } catch (error) { failure = normalizeError(signal.aborted ? signal.reason : error, id, "search"); }
  if (failure && items.size) warnings.set(failure.code, failure);
  const data: SearchPage | undefined = last ? { ...last, contentLanguage: language, items: [...items.values()], pagination: { current: { kind: "page", page: 1 }, next: null, hasMore: failure ? "unknown" : last.pagination.hasMore === "unknown" ? "unknown" : false, totalItems: items.size }, ...(warnings.size ? { warnings: [...warnings.values()] } : {}) } : undefined;
  return { providerId: id, keyword: request.keyword.trim(), searchedKeyword: keyword, contentLanguage: language, state: items.size ? failure || warnings.size ? "partial" : "success" : failure ? errorState(failure) : "empty", ...(data ? { data } : {}), ...(failure ? { error: failure } : {}), pages, elapsedMs: Math.max(0, now() - started) };
}

/** Keep raw source returns available to the search log. Only send matches to the reader. */
export function publicMangaSearchResult(result: MangaFullSearchResult): MangaFullSearchResult {
  const { data } = result;
  if (!data?.items.length) return result;
  const items = data.items.filter(mangaSearchMatcher(result.keyword, result.contentLanguage));
  if (items.length === data.items.length) return result;
  return {
    ...result,
    state: items.length ? result.state : result.error ? errorState(result.error) : "empty",
    data: { ...data, items, pagination: { ...data.pagination, totalItems: items.length } },
  };
}

export function validateMangaFullSearchResponse(value: unknown, id: ProviderId, request: SearchRequest): MangaFullSearchResponse {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new MangaRequestError(id, "search", "PARSE_FAILED");
  const response = value as MangaFullSearchResponse, result = response.result;
  if (response.protocol !== MANGA_SEARCH_ALL_PROTOCOL || !result || result.providerId !== id || result.keyword !== request.keyword.trim() || result.contentLanguage !== (request.contentLanguage ?? "zh") || typeof result.searchedKeyword !== "string" || !Number.isSafeInteger(result.pages) || result.pages < 0 || !Number.isFinite(result.elapsedMs) || result.elapsedMs < 0) throw new MangaRequestError(id, "search", "PARSE_FAILED");
  if (result.data) {
    validateSearchPage(result.data, id, result.contentLanguage);
    if (result.data.items.length > 10000 || result.data.pagination.next) throw new MangaRequestError(id, "search", "PARSE_FAILED");
    const origin = MANGA_SOURCES.find(source => source.id === id)!.origin;
    for (const item of result.data.items) {
      let url: URL;
      try { url = new URL(item.sourceUrl); } catch { throw new MangaRequestError(id, "search", "PARSE_FAILED"); }
      if (url.origin !== origin || url.username || url.password || item.title.length > 500 || item.itemId.length > 8192) throw new MangaRequestError(id, "search", "PARSE_FAILED");
      if (item.coverUrl) {
        try { const cover = new URL(item.coverUrl); if (cover.protocol !== "https:" || cover.username || cover.password) throw new Error(); }
        catch { throw new MangaRequestError(id, "search", "PARSE_FAILED"); }
      }
    }
  }
  if (!result.data && !result.error) throw new MangaRequestError(id, "search", "PARSE_FAILED");
  return structuredClone(response);
}

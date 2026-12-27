import { MangaRequestError } from "./errors";
import { readBoundedJson } from "./node-protocol";
import { MANGA_SEARCH_ALL_ENDPOINT, MANGA_SEARCH_ALL_PROTOCOL, MANGA_SEARCH_ALL_RESULT_LIMIT, validateMangaFullSearchResponse } from "./search-all";
import { PROVIDER_IDS, type MangaAdapter } from "./types";

export function createUnifiedMangaSearchAdapters(testFetch?: typeof fetch): MangaAdapter[] {
  return PROVIDER_IDS.map(providerId => ({
    providerId, accessPath: "restricted_server", operationAccessPaths: { search: "restricted_server" },
    async search(request, { signal }) {
      signal.throwIfAborted();
      const response = await (testFetch ?? globalThis.fetch)(MANGA_SEARCH_ALL_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json", Accept: "application/json",
          ...(request.searchTicket ? { "X-Search-Ticket": request.searchTicket } : {}),
          ...(request.searchId ? { "X-Manga-Search-Id": request.searchId } : {}),
        },
        body: JSON.stringify({ protocol: MANGA_SEARCH_ALL_PROTOCOL, providerId, keyword: request.keyword.trim(), contentLanguage: request.contentLanguage ?? "zh" }),
        mode: "same-origin", credentials: "omit", redirect: "error", cache: "no-store", signal,
      });
      let value: unknown;
      try { value = await readBoundedJson(response, response.ok ? MANGA_SEARCH_ALL_RESULT_LIMIT : 4096, signal); }
      catch { throw new MangaRequestError(providerId, "search", response.status === 504 ? "TIMEOUT" : "PARSE_FAILED"); }
      if (!response.ok) throw new MangaRequestError(providerId, "search", response.status === 429 ? "RATE_LIMITED" : response.status === 400 ? "INVALID_REQUEST" : response.status === 504 ? "TIMEOUT" : "ACCESS_FAILED", { httpStatus: response.status });
      const { result } = validateMangaFullSearchResponse(value, providerId, request);
      if (!result.data || (!result.data.items.length && result.error)) {
        const error = result.error!;
        throw new MangaRequestError(providerId, "search", error.code, { httpStatus: error.httpStatus, retryAfterMs: error.retryAfterMs });
      }
      return result.data;
    },
  }));
}

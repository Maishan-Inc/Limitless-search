import { MangaRequestError } from "./errors";
import { postMangaApi } from "./browser-api";
import { readBoundedJson } from "./node-protocol";
import { MANGA_SEARCH_ALL_ENDPOINT, MANGA_SEARCH_ALL_PROTOCOL, MANGA_SEARCH_ALL_RESULT_LIMIT, validateMangaFullSearchResponse } from "./search-all";
import { PROVIDER_IDS, type MangaAdapter } from "./types";

export function createUnifiedMangaSearchAdapters(testFetch?: typeof fetch): MangaAdapter[] {
  return PROVIDER_IDS.map(providerId => ({
    providerId, accessPath: "restricted_server", operationAccessPaths: { search: "restricted_server" },
    async search(request, { signal }) {
      const response = await postMangaApi(MANGA_SEARCH_ALL_ENDPOINT, {
        protocol: MANGA_SEARCH_ALL_PROTOCOL, providerId, keyword: request.keyword.trim(), contentLanguage: request.contentLanguage ?? "zh",
      }, providerId, "search", signal, testFetch, {
        ...(request.searchTicket ? { "X-Search-Ticket": request.searchTicket } : {}),
        ...(request.searchId ? { "X-Manga-Search-Id": request.searchId } : {}),
      });
      let value: unknown;
      try { value = await readBoundedJson(response, MANGA_SEARCH_ALL_RESULT_LIMIT, signal); }
      catch { throw new MangaRequestError(providerId, "search", signal.aborted ? "CANCELLED" : "PARSE_FAILED"); }
      const { result } = validateMangaFullSearchResponse(value, providerId, request);
      if (!result.data || (!result.data.items.length && result.error)) {
        const error = result.error!;
        throw new MangaRequestError(providerId, "search", error.code, { httpStatus: error.httpStatus, retryAfterMs: error.retryAfterMs });
      }
      return result.data;
    },
  }));
}

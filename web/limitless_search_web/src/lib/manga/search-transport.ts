import { MangaRequestError } from "./errors";
import { postMangaApi } from "./browser-api";
import { MANGA_SEARCH_ENDPOINT, nodeSearchPayload, readBoundedJson } from "./node-protocol";
import { MANGA_SEARCH_RESULT_LIMIT, validateMangaSearchResponse } from "./search-protocol";
import { SEARCH_ONLY_PROVIDER_IDS, type MangaAdapter, type SearchOnlyProviderId, type SearchPage, type SearchRequest } from "./types";

export interface MangaPublicSearchTransport {
  search(providerId: SearchOnlyProviderId, request: SearchRequest, signal: AbortSignal): Promise<SearchPage>;
}
export function createRestrictedMangaSearchTransport(testFetch?: typeof fetch): MangaPublicSearchTransport {
  return {
    async search(id, request, signal) {
      const payload = nodeSearchPayload(id, request);
      const response = await postMangaApi(MANGA_SEARCH_ENDPOINT, payload, id, "search", signal, testFetch);
      let data: unknown;
      try { data = await readBoundedJson(response, MANGA_SEARCH_RESULT_LIMIT, signal); }
      catch { throw new MangaRequestError(id, "search", signal.aborted ? "CANCELLED" : "PARSE_FAILED"); }
      signal.throwIfAborted();
      return validateMangaSearchResponse(data, id, request).data;
    },
  };
}
/** Deliberately exposes search only: no synthetic detail, catalog, reader, or download methods. */
export const createSearchOnlyMangaAdapters = (transport = createRestrictedMangaSearchTransport()): MangaAdapter[] => SEARCH_ONLY_PROVIDER_IDS.map(providerId => ({ providerId, accessPath: "restricted_server", operationAccessPaths: { search: "restricted_server" }, search: (request, { signal }) => transport.search(providerId, request, signal) }));

import { MangaRequestError } from "./errors";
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
      if (!testFetch && typeof window === "undefined") throw new MangaRequestError(id, "search", "UNAVAILABLE");
      signal.throwIfAborted();
      const response = await (testFetch ?? globalThis.fetch)(MANGA_SEARCH_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(payload), mode: "same-origin", credentials: "omit", redirect: "error", cache: "no-store", signal });
      if (response.type === "opaque" || response.status === 0) throw new MangaRequestError(id, "search", "ACCESS_FAILED");
      let data: unknown;
      try { data = await readBoundedJson(response, response.ok ? MANGA_SEARCH_RESULT_LIMIT : 4096, signal); }
      catch { throw new MangaRequestError(id, "search", "PARSE_FAILED"); }
      if (!response.ok) {
        const value = data as { error?: string; upstreamStatus?: number; retryAfterMs?: number };
        const codes = { geoip_blocking: "GEOIP_BLOCKING", maintenance: "MAINTENANCE", upstream_error: "UPSTREAM_ERROR", upstream_unauthorized: "UPSTREAM_UNAUTHORIZED", source_disabled: "SOURCE_DISABLED", source_config_unavailable: "SOURCE_CONFIG_UNAVAILABLE", content_language_unsupported: "CONTENT_LANGUAGE_UNSUPPORTED", source_parse_failed: "PARSE_FAILED", source_access_failed: "ACCESS_FAILED", invalid_request: "INVALID_REQUEST", operation_unavailable: "UNAVAILABLE", protocol_mismatch: "PROTOCOL_MISMATCH" } as const;
        const code = value && typeof value.error === "string" && Object.hasOwn(codes, value.error) ? codes[value.error as keyof typeof codes] : response.status === 429 ? "RATE_LIMITED" : response.status === 504 ? "TIMEOUT" : "HTTP_ERROR";
        throw new MangaRequestError(id, "search", code, { httpStatus: Number.isInteger(value?.upstreamStatus) ? value.upstreamStatus : response.status, ...(typeof value?.retryAfterMs === "number" && Number.isFinite(value.retryAfterMs) ? { retryAfterMs: Math.min(300_000, Math.max(0, value.retryAfterMs)) } : {}) });
      }
      if (response.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") throw new MangaRequestError(id, "search", "PROTOCOL_MISMATCH");
      signal.throwIfAborted();
      return validateMangaSearchResponse(data, id, request).data;
    },
  };
}
/** Deliberately exposes search only: no synthetic detail, catalog, reader, or download methods. */
export const createSearchOnlyMangaAdapters = (transport = createRestrictedMangaSearchTransport()): MangaAdapter[] => SEARCH_ONLY_PROVIDER_IDS.map(providerId => ({ providerId, accessPath: "restricted_server", operationAccessPaths: { search: "restricted_server" }, search: (request, { signal }) => transport.search(providerId, request, signal) }));

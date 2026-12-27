/** Server composition of the existing adapters and node gateway. No new source protocol or credentials in the client. */
import { createMangaNodeGateway } from "./node-server";
import { createMangaNodeTransport } from "./node-transport";
import { createMangaSourceAdapters } from "./providers";
import { createRestrictedMangaSearchBackend } from "./restricted-search-server";
import { isSearchOnlyProvider } from "./search-protocol";
import { collectMangaSearch, MANGA_SEARCH_ALL_PROTOCOL, MANGA_SEARCH_ALL_RESULT_LIMIT, MANGA_SEARCH_ALL_TIMEOUT_MS, parseMangaFullSearchRequest, publicMangaSearchResult, type MangaFullSearchResult } from "./search-all";
import { errorState, MangaRequestError } from "./errors";
import { readBoundedJson } from "./node-protocol";
import { mangaAdminSameOrigin } from "./admin-origin";
import type { ProviderId, SearchPage, SearchRequest } from "./types";

interface GatewayOptions {
  siteOrigin?: () => string | undefined;
  authorize?: (request: Request, keyword: string, provider: ProviderId) => Promise<Response | null>;
  permission?: (id: ProviderId) => Promise<"allowed" | "source_disabled" | "source_config_unavailable">;
  record?: (searchId: string, result: MangaFullSearchResult) => Promise<void>;
  search?: (id: ProviderId, request: SearchRequest, signal: AbortSignal) => Promise<SearchPage>;
  timeoutMs?: number;
}
const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const fail = (error: string, status: number) => new Response(JSON.stringify({ error }), { status, headers });
function defaultBackend() {
  const gateway = createMangaNodeGateway();
  const transport = createMangaNodeTransport(async (input, init) => {
    const origin = new URL(process.env.MANGA_SITE_ORIGIN || "http://localhost");
    return gateway(new Request(new URL(String(input), origin), { ...init, headers: { ...Object.fromEntries(new Headers(init?.headers)), Origin: origin.origin, Host: origin.host } }));
  });
  const legacy = createMangaSourceAdapters({ searchTransport: transport });
  const restricted = createRestrictedMangaSearchBackend();
  return (id: ProviderId, request: SearchRequest, signal: AbortSignal) => isSearchOnlyProvider(id)
    ? restricted.search(id, request, signal) : legacy.find(adapter => adapter.providerId === id)!.search(request, { signal });
}

export function createMangaFullSearchGateway(options: GatewayOptions = {}) {
  const search = options.search ?? defaultBackend();
  let active = 0, windowAt = Date.now(), requests = 0;
  return async (request: Request): Promise<Response> => {
    if (request.method !== "POST") return fail("method_not_allowed", 405);
    const configured = options.siteOrigin?.();
    if (request.headers.get("Sec-Fetch-Site") === "cross-site" || (configured ? request.headers.get("Origin") !== configured : !mangaAdminSameOrigin(request))) return fail("origin_rejected", 403);
    if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") return fail("json_required", 415);
    let parsed: ReturnType<typeof parseMangaFullSearchRequest>;
    try { parsed = parseMangaFullSearchRequest(await readBoundedJson(new Response(request.body), 4096, request.signal)); }
    catch { return fail("invalid_request", 400); }
    const denied = await options.authorize?.(request, parsed.request.keyword, parsed.providerId);
    if (denied) return denied;
    const trace = request.headers.get("X-Manga-Search-Id");
    const searchId = trace && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(trace) ? trace : crypto.randomUUID();
    const controller = new AbortController(), cancel = () => controller.abort(new MangaRequestError(parsed.providerId, "search", "CANCELLED"));
    request.signal.addEventListener("abort", cancel, { once: true });
    if (request.signal.aborted) cancel();
    const timer = setTimeout(() => controller.abort(new MangaRequestError(parsed.providerId, "search", "TIMEOUT")), options.timeoutMs ?? MANGA_SEARCH_ALL_TIMEOUT_MS);
    if (Date.now() - windowAt >= 60_000) { windowAt = Date.now(); requests = 0; }
    const busy = active >= 4 || requests >= 120;
    if (!busy) { active++; requests++; }
    let result: MangaFullSearchResult;
    try {
      result = await collectMangaSearch(parsed.providerId, parsed.request, controller.signal, async (input, signal) => {
        const decision = await options.permission?.(parsed.providerId) ?? "allowed";
        signal.throwIfAborted();
        if (decision !== "allowed") throw new MangaRequestError(parsed.providerId, "search", decision === "source_disabled" ? "SOURCE_DISABLED" : "SOURCE_CONFIG_UNAVAILABLE");
        if (busy) throw new MangaRequestError(parsed.providerId, "search", "RATE_LIMITED", { retryAfterMs: 60_000 });
        return search(parsed.providerId, input, signal);
      });
      let body = JSON.stringify({ protocol: MANGA_SEARCH_ALL_PROTOCOL, result });
      if (new TextEncoder().encode(body).length > MANGA_SEARCH_ALL_RESULT_LIMIT) {
        const error = new MangaRequestError(parsed.providerId, "search", "PARSE_FAILED").diagnostic;
        result = { ...result, state: errorState(error), data: undefined, error };
        body = JSON.stringify({ protocol: MANGA_SEARCH_ALL_PROTOCOL, result });
      } else {
        const matches = publicMangaSearchResult(result);
        if (matches !== result) body = JSON.stringify({ protocol: MANGA_SEARCH_ALL_PROTOCOL, result: matches });
      }
      // Logs contain server-parsed data, including successful earlier pages after an upstream failure.
      await options.record?.(searchId, result).catch(error => { console.error("Manga search log write failed", error instanceof Error ? error.name : "unknown"); });
      return new Response(body, { headers });
    } finally {
      clearTimeout(timer); request.signal.removeEventListener("abort", cancel); controller.abort(); if (!busy) active--;
    }
  };
}

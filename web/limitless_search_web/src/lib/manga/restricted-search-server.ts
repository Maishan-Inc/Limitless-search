/** Server-only fixed public search contracts; never exported by the browser barrel. */
import { mangaRequestMatchesConfiguredOrigin } from "./configured-origin";
import { createMangaOutbound, parseMangaProxy } from "./node-outbound";
import { MangaRequestError, normalizeError } from "./errors";
import { MangaIndexCache } from "./index-cache";
import { MANGA_DOCUMENT_LIMIT, MANGA_SEARCH_PROTOCOL, nodeSearchPayload, parseNodeSearchPayload, readBoundedBytes, readBoundedJson } from "./node-protocol";
import { MANGA_SEARCH_RESULT_LIMIT, isSearchOnlyProvider, validateMangaSearchResponse, type MangaSearchResponse } from "./search-protocol";
import { assertSearchLanguage, buildSearchRequest, MANGA_PLUS_API_ORIGIN, MANGA_SOURCES, mangaPlusIndexUrl } from "./sources";
import type { MangaItem, ProviderId, SearchOnlyProviderId, SearchPage, SearchRequest } from "./types";
import { parseDongmanSearch } from "./providers/dongman";
import { parseTonariSearch } from "./providers/tonarinoyj";
import { parseGanganIndex } from "./providers/ganganonline";
import { parseGanmaSearch } from "./providers/ganma";
import { parseMangaPlusIndex } from "./providers/mangaplus";
import { searchMangaIndex, uniqueSearchItems } from "./providers/search-utils";

export const GANGAN_INDEX_TTL_MS = 10 * 60_000;
export const MANGA_PLUS_INDEX_TTL_MS = 5 * 60_000;
const GANMA_ACTION_TTL_MS = 10 * 60_000;
type PublicRequest = { url: string; method?: "GET" | "POST"; action?: string; body?: string };
const sourceOrigin = (id: SearchOnlyProviderId) => MANGA_SOURCES.find(source => source.id === id)!.origin;
const ganmaScriptPath = /^\/web\/_next\/static\/chunks\/app\/\(site\)\/search\/page-[a-f\d]+\.js$/;

/** Includes configuration reads and adapters that accidentally ignore cancellation. */
function withAbort<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const finish = (value: T | undefined, error?: unknown) => {
      signal.removeEventListener("abort", abort);
      if (error !== undefined) reject(error); else resolve(value as T);
    };
    const abort = () => finish(undefined, signal.reason);
    if (signal.aborted) { abort(); return; }
    signal.addEventListener("abort", abort, { once: true });
    void Promise.resolve().then(() => { signal.throwIfAborted(); return work(); }).then(value => finish(value), error => finish(undefined, error));
  });
}

function assertPublicTarget(id: SearchOnlyProviderId, request: PublicRequest): URL {
  const url = new URL(request.url);
  if (url.protocol !== "https:" || url.username || url.password || url.hash || url.origin !== (id === "mangaplus" ? MANGA_PLUS_API_ORIGIN : sourceOrigin(id))) throw new MangaRequestError(id, "search", "INVALID_REQUEST");
  const allowed = id === "ganganonline" ? url.pathname === "/search" && !url.search
    : id === "mangaplus" ? ["en", "fr", "ru"].some(language => ["serializing", "completed", "one-shot"].some(category => url.href === mangaPlusIndexUrl(language as "en" | "fr" | "ru", category as "serializing" | "completed" | "one-shot")))
    : id === "ganma" && ganmaScriptPath.test(url.pathname) ? !url.search && !request.action
    : url.pathname === (id === "ganma" ? "/web/search" : "/search") && [...url.searchParams.keys()].length === 1 && !!url.searchParams.get(id === "tonarinoyj" ? "q" : "keyword");
  if (!allowed || (request.method === "POST" && (id !== "ganma" || !request.action || !/^[a-f\d]{40,64}$/.test(request.action))) || (request.action && (request.method !== "POST" || id !== "ganma"))) throw new MangaRequestError(id, "search", "INVALID_REQUEST");
  return url;
}

let configuredOutbound: typeof fetch | undefined;
const restrictedFetch: typeof fetch = (...args) => {
  if (!process.env.MANGA_PROXY?.trim()) return globalThis.fetch(...args);
  configuredOutbound ??= createMangaOutbound(parseMangaProxy(process.env.MANGA_PROXY, process.env.PROXY_HOST_GATEWAY));
  return configuredOutbound(...args);
};
export function createRestrictedMangaSearchBackend(outbound: typeof fetch = restrictedFetch, now: () => number = Date.now) {
  const indexes = new MangaIndexCache(8, now);
  let ganmaScript: { url: string; expiresAt: number } | undefined;
  let ganmaAction: { value: string; expiresAt: number } | undefined;
  const read = async (id: SearchOnlyProviderId, request: PublicRequest, signal: AbortSignal) => {
    const initial = assertPublicTarget(id, request);
    let target = initial;
    for (let redirects = 0; ; redirects++) {
      signal.throwIfAborted();
      let response: Response;
      try {
        response = await outbound(target.href, { method: request.method ?? "GET", ...(request.body !== undefined ? { body: request.body } : {}), headers: { Accept: id === "mangaplus" ? "application/x-protobuf" : request.action ? "text/x-component" : "text/html,application/javascript;q=0.8", "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/156.0.0.0 Safari/537.36", ...(request.action ? { "Next-Action": request.action, Origin: sourceOrigin(id), "Content-Type": "text/plain;charset=UTF-8" } : {}) }, redirect: "manual", credentials: "omit", cache: "no-store", signal });
      } catch (error) {
        if (signal.aborted) throw signal.reason;
        throw error;
      }
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("Location");
        await response.body?.cancel().catch(() => {});
        if (!location || redirects >= 2 || request.method === "POST") throw new MangaRequestError(id, "search", "ACCESS_FAILED");
        const next = new URL(location, target);
        if (next.origin !== initial.origin || next.pathname !== initial.pathname || next.search !== initial.search || next.username || next.password || next.hash) throw new MangaRequestError(id, "search", "ACCESS_FAILED");
        assertPublicTarget(id, { ...request, url: next.href }); target = next; continue;
      }
      if (response.status !== 200 && !(id === "tonarinoyj" && response.status === 404)) {
        const retry = response.headers.get("Retry-After");
        await response.body?.cancel().catch(() => {});
        const delay = retry && /^\d+$/.test(retry) ? Number(retry) * 1000 : retry ? Date.parse(retry) - now() : NaN;
        throw new MangaRequestError(id, "search", response.status === 429 ? "RATE_LIMITED" : response.status === 503 ? "MAINTENANCE" : "HTTP_ERROR", { httpStatus: response.status, ...(Number.isFinite(delay) ? { retryAfterMs: Math.min(300_000, Math.max(0, delay)) } : {}) });
      }
      const mime = response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
      const expected = id === "mangaplus" ? ["application/x-protobuf"] : request.action ? ["text/x-component"] : ganmaScriptPath.test(initial.pathname) ? ["application/javascript", "text/javascript"] : ["text/html", "application/xhtml+xml"];
      if (!mime || !expected.includes(mime)) { await response.body?.cancel().catch(() => {}); throw new MangaRequestError(id, "search", "PARSE_FAILED"); }
      try {
        const bytes = await readBoundedBytes(response, MANGA_DOCUMENT_LIMIT, signal);
        return { bytes, status: response.status };
      } catch {
        if (signal.aborted) throw signal.reason;
        throw new MangaRequestError(id, "search", "PARSE_FAILED");
      }
    }
  };
  const text = async (id: SearchOnlyProviderId, request: PublicRequest, signal: AbortSignal) => {
    const result = await read(id, request, signal);
    try { return { body: new TextDecoder("utf-8", { fatal: true }).decode(result.bytes), status: result.status }; }
    catch { throw new MangaRequestError(id, "search", "PARSE_FAILED"); }
  };
  const ganmaHtml = async (request: SearchRequest, signal: AbortSignal) => {
    const result = await text("ganma", { url: buildSearchRequest("ganma", { ...request, pagination: { kind: "page", page: 1 } }).url }, signal);
    const path = result.body.match(/<script\b[^>]*\bsrc="(\/web\/_next\/static\/chunks\/app\/\(site\)\/search\/page-[a-f\d]+\.js)"/)?.[1];
    if (path && ganmaScriptPath.test(path)) ganmaScript = { url: sourceOrigin("ganma") + path, expiresAt: now() + GANMA_ACTION_TTL_MS };
    return result.body;
  };
  return {
    async search(id: SearchOnlyProviderId, request: SearchRequest, signal: AbortSignal): Promise<SearchPage> {
      nodeSearchPayload(id, request);
      const language = assertSearchLanguage(id, request);
      signal.throwIfAborted();
      if (id === "dongman" || id === "tonarinoyj") {
        const result = await text(id, { url: buildSearchRequest(id, request).url }, signal);
        const page = id === "dongman" ? parseDongmanSearch(result.body, request) : parseTonariSearch(result.body, request);
        if (result.status === 404 && page.items.length) throw new MangaRequestError(id, "search", "HTTP_ERROR", { httpStatus: 404 });
        return page;
      }
      if (id === "ganma") {
        if (request.pagination.kind === "page") return parseGanmaSearch(await ganmaHtml(request, signal), request);
        if (!ganmaAction || ganmaAction.expiresAt <= now()) {
          if (!ganmaScript || ganmaScript.expiresAt <= now()) await ganmaHtml(request, signal);
          if (!ganmaScript) throw new MangaRequestError(id, "search", "PARSE_FAILED");
          const script = await text(id, { url: ganmaScript.url }, signal);
          const action = script.body.match(/createServerReference\)\("([a-f\d]{40,64})"[^;]+"searchByKeyword"/)?.[1];
          if (!action) throw new MangaRequestError(id, "search", "PARSE_FAILED");
          ganmaAction = { value: action, expiresAt: now() + GANMA_ACTION_TTL_MS };
        }
        const response = await text(id, { url: buildSearchRequest(id, { ...request, pagination: { kind: "page", page: 1 } }).url, method: "POST", action: ganmaAction.value, body: JSON.stringify([{ keyword: request.keyword.trim(), after: request.pagination.cursor }]) }, signal);
        return parseGanmaSearch(response.body, request, "action");
      }
      const key = JSON.stringify([id, language]);
      let index = indexes.get(key);
      if (!index) {
        if (id === "ganganonline") index = parseGanganIndex((await text(id, { url: buildSearchRequest(id, request).url }, signal)).body);
        else {
          const titles: MangaItem[] = [];
          // Match all three official library tabs. If any fails, do not label a partial index complete.
          for (const category of ["serializing", "completed", "one-shot"] as const) {
            const result = await read("mangaplus", { url: mangaPlusIndexUrl(language as "en" | "fr" | "ru", category) }, signal);
            titles.push(...parseMangaPlusIndex(result.bytes, language as "en" | "fr" | "ru"));
          }
          index = uniqueSearchItems(titles);
        }
        signal.throwIfAborted();
        indexes.set(key, index, id === "ganganonline" ? GANGAN_INDEX_TTL_MS : MANGA_PLUS_INDEX_TTL_MS);
      }
      return searchMangaIndex(id, language, index, request);
    },
  };
}

type SourcePermission = (id: ProviderId) => Promise<"allowed" | "source_disabled" | "source_config_unavailable">;
type GatewayOptions = { outbound?: typeof fetch; permission?: SourcePermission; siteOrigin?: () => string | undefined; now?: () => number; timeoutMs?: number };
const responseHeaders = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const failure = (error: string, status: number, upstreamStatus?: number, retryAfterMs?: number) => new Response(JSON.stringify({ error, ...(upstreamStatus !== undefined ? { upstreamStatus } : {}), ...(retryAfterMs !== undefined ? { retryAfterMs } : {}) }), { status, headers: responseHeaders });

/** Fixed five-source search endpoint, same global policy and bounded admission as the dedicated node. */
export function createRestrictedMangaSearchGateway(options: GatewayOptions = {}) {
  const now = options.now ?? Date.now;
  const backend = createRestrictedMangaSearchBackend(options.outbound, now);
  let active = 0, windowAt = now(), requests = 0;
  return async (request: Request): Promise<Response> => {
    if (request.method !== "POST") return failure("method_not_allowed", 405);
    const configuredOrigin = options.siteOrigin?.();
    if (!mangaRequestMatchesConfiguredOrigin(request, configuredOrigin, process.env.MANGA_NODE_LOOPBACK === "1")) return failure("origin_rejected", 403);
    if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") return failure("json_required", 415);
    if (now() - windowAt >= 60_000) { windowAt = now(); requests = 0; }
    if (active >= 4 || requests >= 120) return failure("gateway_busy", 429, undefined, 60_000);
    active++; requests++;
    const controller = new AbortController(), cancel = () => controller.abort(new MangaRequestError("dongman", "search", "CANCELLED"));
    request.signal.addEventListener("abort", cancel, { once: true }); if (request.signal.aborted) cancel();
    const timer = setTimeout(() => controller.abort(new MangaRequestError("dongman", "search", "TIMEOUT")), options.timeoutMs ?? 15_000);
    let id: ProviderId = "dongman";
    try {
      let input: unknown;
      try { input = await withAbort(controller.signal, () => readBoundedJson(new Response(request.body), 4096, controller.signal)); }
      catch { controller.signal.throwIfAborted(); return failure("invalid_request", 400); }
      const parsed = parseNodeSearchPayload(input); id = parsed.providerId;
      if (!isSearchOnlyProvider(id)) return failure("operation_unavailable", 400);
      if ((input as { protocol?: unknown }).protocol !== MANGA_SEARCH_PROTOCOL) return failure("protocol_mismatch", 400);
      if (options.permission) {
        const decision = await withAbort(controller.signal, () => options.permission!(id));
        controller.signal.throwIfAborted();
        if (decision !== "allowed") return failure(decision, decision === "source_disabled" ? 403 : 503);
      }
      const language = assertSearchLanguage(id, parsed.request);
      const providerId = id;
      const data = await withAbort(controller.signal, () => backend.search(providerId, parsed.request, controller.signal));
      controller.signal.throwIfAborted();
      const result = validateMangaSearchResponse({ protocol: MANGA_SEARCH_PROTOCOL, providerId: id, contentLanguage: language, data, fetchedAt: new Date(now()).toISOString() } satisfies MangaSearchResponse, id, parsed.request);
      const body = JSON.stringify(result);
      if (new TextEncoder().encode(body).length > MANGA_SEARCH_RESULT_LIMIT) return failure("source_parse_failed", 502);
      return new Response(body, { headers: responseHeaders });
    } catch (error) {
      const safe = normalizeError(controller.signal.aborted ? controller.signal.reason : error, id, "search");
      const names = { INVALID_REQUEST: "invalid_request", INVALID_KEYWORD_LENGTH: "invalid_request", CONTENT_LANGUAGE_UNSUPPORTED: "content_language_unsupported", GEOIP_BLOCKING: "geoip_blocking", MAINTENANCE: "maintenance", UPSTREAM_ERROR: "upstream_error", UPSTREAM_UNAUTHORIZED: "upstream_unauthorized", PARSE_FAILED: "source_parse_failed", ACCESS_FAILED: "source_access_failed", UNAVAILABLE: "operation_unavailable" } as const;
      const status = safe.code === "RATE_LIMITED" ? 429 : safe.code === "TIMEOUT" ? 504 : safe.code === "CANCELLED" ? 408 : ["INVALID_REQUEST", "INVALID_KEYWORD_LENGTH", "CONTENT_LANGUAGE_UNSUPPORTED"].includes(safe.code) ? 400 : safe.code === "MAINTENANCE" ? 503 : 502;
      return failure(Object.hasOwn(names, safe.code) ? names[safe.code as keyof typeof names] : safe.code === "RATE_LIMITED" ? "upstream_rate_limited" : safe.code === "TIMEOUT" ? "upstream_timeout" : safe.code === "CANCELLED" ? "request_cancelled" : "source_access_failed", status, safe.httpStatus, safe.retryAfterMs);
    } finally { clearTimeout(timer); request.signal.removeEventListener("abort", cancel); controller.abort(); active--; }
  };
}

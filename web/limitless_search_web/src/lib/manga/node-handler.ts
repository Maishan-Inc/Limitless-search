import { timingSafeEqual } from "node:crypto";
import { MangaRequestError } from "./errors";
import { createMangaNodeBackend } from "./node-backend";
import { MANGA_DOCUMENT_LIMIT, MANGA_NODE_PROTOCOL, parseNodeSearchPayload, readBoundedBytes, readBoundedJson } from "./node-protocol";
import { MANGA_IMAGE_LIMIT } from "./node-source-protocol";
import { buildSearchRequest } from "./sources";
import { LEGACY_PROVIDER_IDS } from "./types";

const routes = {
  "/api/v2/manga/search-document": "search",
  "/api/v2/manga/source-document": "document",
  "/api/v2/manga/image-bytes": "image",
} as const;
const TIMEOUT_MS = 12000;
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
const failure = (error: string, status: number, upstreamStatus?: number) => json({ error, ...(upstreamStatus ? { upstreamStatus } : {}) }, status);
const desktopAgent = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36";
const mobileAgent = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";

/** The HTTP node accepts only fixed adapter operations. It has no generic fetch route. */
export function createBundledMangaHandler(key: string, outbound: typeof fetch) {
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(key)) throw new Error("Invalid manga node key");
  const token = Buffer.from("Bearer " + key);
  const backend = createMangaNodeBackend(outbound);
  let active = 0;
  return async (request: Request): Promise<Response> => {
    const path = new URL(request.url);
    if (path.pathname === "/healthz" && !path.search && request.method === "GET") {
      return json({ protocol: MANGA_NODE_PROTOCOL, configured: true, providers: LEGACY_PROVIDER_IDS, operations: ["searchDocument", "sourceDocument", "imageBytes"] });
    }
    if (path.search || !Object.hasOwn(routes, path.pathname)) return failure("not_found", 404);
    const auth = Buffer.from(request.headers.get("Authorization") ?? "");
    if (auth.length !== token.length || !timingSafeEqual(token, auth)) return failure("node_unauthorized", 401);
    if (request.method !== "POST") return failure("method_not_allowed", 405);
    if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") return failure("json_required", 415);
    if (active >= 4) return failure("node_busy", 429);
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    const signal = AbortSignal.any([request.signal, timeout]);
    active++;
    let response: Response | undefined;
    try {
      let body: unknown;
      try { body = await readBoundedJson(new Response(request.body, { headers: request.headers }), 4096, signal); }
      catch { signal.throwIfAborted(); return failure("invalid_request", 400); }
      const route = routes[path.pathname as keyof typeof routes];
      if (route === "document") return json(await backend.sourceDocument(body, signal));
      if (route === "image") {
        const result = await backend.imageBytes(body, signal);
        if (result.bytes.length > MANGA_IMAGE_LIMIT) return failure("image_too_large", 502);
        return new Response(new Uint8Array(result.bytes), { headers: { ...headers, "Content-Type": result.contentType, "X-Manga-Page-Index": String(result.pageIndex), "X-Manga-Page-Count": String(result.expectedPages) } });
      }
      const parsed = parseNodeSearchPayload(body);
      if ((body as { protocol?: unknown }).protocol !== MANGA_NODE_PROTOCOL || !(LEGACY_PROVIDER_IDS as readonly string[]).includes(parsed.providerId)) return failure("invalid_request", 400);
      const spec = buildSearchRequest(parsed.providerId, parsed.request);
      const initial = new URL(spec.url);
      let target = initial, method = spec.method, form = spec.body?.toString();
      for (let redirects = 0; ; redirects++) {
        signal.throwIfAborted();
        response = await outbound(target.href, { method, body: form, signal, credentials: "omit", redirect: "manual", headers: {
          Accept: "text/html,application/xhtml+xml", "Accept-Encoding": "identity", "User-Agent": parsed.providerId === "rumanhua" ? mobileAgent : desktopAgent,
          ...(form !== undefined ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
        } });
        if (![301, 302, 303, 307, 308].includes(response.status)) break;
        const location = response.headers.get("Location");
        await response.body?.cancel();
        if (!location || redirects >= 2) return failure("upstream_unavailable", 502);
        const next = new URL(location, target);
        if (next.origin !== initial.origin || next.username || next.password || next.hash) return failure("upstream_unavailable", 502);
        if (response.status === 303 || ([301, 302].includes(response.status) && method === "POST")) { method = "GET"; form = undefined; }
        target = next;
      }
      if (response.status !== 200) return failure(response.status === 429 ? "upstream_rate_limited" : "upstream_rejected", response.status === 429 ? 429 : 502, response.status);
      const contentType = response.headers.get("Content-Type") ?? "";
      let document: string;
      try {
        const bytes = await readBoundedBytes(response, MANGA_DOCUMENT_LIMIT, signal);
        if (parsed.providerId === "rumanhua" && /^application\/json(?:\s*;|$)/i.test(contentType)) {
          const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
          if (/"code"\s*:\s*-1\b/.test(text) && text.includes("搜索繁忙")) return failure("upstream_rate_limited", 429);
          return failure("source_parse_failed", 502);
        }
        if (!/^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(contentType)) return failure("invalid_document", 502);
        const encoding = /charset\s*=\s*["']?([^\s;"']+)/i.exec(contentType)?.[1] ?? "utf-8";
        document = new TextDecoder(encoding, { fatal: true }).decode(bytes);
      } catch { signal.throwIfAborted(); return failure("invalid_document", 502); }
      if (!document.trim()) return failure("empty_document", 502);
      return json({ protocol: MANGA_NODE_PROTOCOL, providerId: parsed.providerId, sourceUrl: spec.url, contentType, document, fetchedAt: new Date().toISOString() });
    } catch (error) {
      if (request.signal.aborted) return failure("request_cancelled", 408);
      if (timeout.aborted) return failure("upstream_timeout", 504);
      if (error instanceof MangaRequestError) {
        const { code, httpStatus } = error.diagnostic;
        switch (code) {
          case "INVALID_REQUEST": case "INVALID_KEYWORD_LENGTH": case "CONTENT_LANGUAGE_UNSUPPORTED": return failure("invalid_request", 400);
          case "PARSE_FAILED": return failure("source_parse_failed", 502, httpStatus);
          case "INVALID_IMAGE": return failure("image_invalid", 502, httpStatus);
          case "EXPIRED_IMAGE": return failure("image_expired", 502, httpStatus);
          case "UNAVAILABLE": return failure("operation_unavailable", 400);
          case "RATE_LIMITED": return failure("upstream_rate_limited", 429, httpStatus);
          default: return failure("upstream_unavailable", 502, httpStatus);
        }
      }
      return failure("upstream_unavailable", 502);
    } finally {
      await response?.body?.cancel().catch(() => {});
      active--;
    }
  };
}

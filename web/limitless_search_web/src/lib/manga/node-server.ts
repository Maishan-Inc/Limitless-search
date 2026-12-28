/** Server-only gateway. Never export node credentials through the browser barrel. */
import { configuredMangaSiteOrigin, mangaRequestMatchesConfiguredOrigin } from "./configured-origin";
import { MangaRequestError } from "./errors";
import { LEGACY_PROVIDER_IDS, type ProviderId } from "./types";
import { imageFormat } from "./media";
import {
  MANGA_DOCUMENT_LIMIT,
  nodeSearchPayload,
  parseNodeSearchPayload,
  readBoundedJson,
  readBoundedBytes,
  ResponseReadError,
  validateSearchDocument,
} from "./node-protocol";
import {
  MANGA_IMAGE_LIMIT,
  parseImagePayload,
  parseSourcePayload,
  validateSourceDocument,
} from "./node-source-protocol";

type Environment = {
  MANGA_NODE_URL?: string;
  MANGA_NODE_KEY?: string;
  MANGA_NODE_LOOPBACK?: string;
  MANGA_SITE_ORIGIN?: string;
  NODE_ENV?: string;
};
type GatewayKind = "search-document" | "source-document" | "image-bytes";
function nodeEnvironment(): Environment {
  const { MANGA_NODE_URL, MANGA_NODE_KEY, MANGA_NODE_LOOPBACK, MANGA_SITE_ORIGIN, NODE_ENV } = process.env;
  return { MANGA_NODE_URL, MANGA_NODE_KEY, MANGA_NODE_LOOPBACK, MANGA_SITE_ORIGIN, NODE_ENV };
}
const headers = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
const jsonError = (error: string, status: number, upstreamStatus?: number, retryAfterMs?: number) =>
  new Response(
    JSON.stringify({ error, ...(upstreamStatus ? { upstreamStatus } : {}), ...(retryAfterMs ? { retryAfterMs } : {}) }),
    { status, headers },
  );
function configuration(
  env: Environment,
  kind: GatewayKind,
): { url: string; key: string; siteOrigin?: string; allowHttp: boolean } | undefined {
  try {
    const url = new URL(env.MANGA_NODE_URL || "");
    const loopback = ["127.0.0.1", "[::1]"].includes(url.hostname);
    const loopbackNode = env.MANGA_NODE_LOOPBACK === "1" && url.protocol === "http:" && loopback;
    const localDev = env.NODE_ENV !== "production" && url.protocol === "http:" && (loopback || url.hostname === "localhost");
    const allowHttp = loopbackNode || localDev;
    const siteOrigin = configuredMangaSiteOrigin(env.MANGA_SITE_ORIGIN, allowHttp);
    if ((url.protocol !== "https:" && !allowHttp) ||
      (env.MANGA_SITE_ORIGIN ? !siteOrigin : !loopbackNode) ||
      url.username || url.password || url.search || url.hash || url.pathname !== "/" ||
      !/^[A-Za-z0-9_-]{43,128}$/.test(env.MANGA_NODE_KEY || "")) return;
    return {
      url: new URL("/api/v2/manga/" + kind, url).href,
      key: env.MANGA_NODE_KEY!,
      siteOrigin,
      allowHttp,
    };
  } catch {
    return;
  }
}
export function mangaNodeConfigured(env: Environment = nodeEnvironment()): boolean {
  return !!configuration(env, "search-document");
}
/** Exact Origin + dedicated Key + bounded fixed-contract input; no arbitrary target relay. */
export function createMangaNodeGateway(
  env: () => Environment = nodeEnvironment,
  outbound: typeof fetch = (...args) => globalThis.fetch(...args),
  kind: GatewayKind = "search-document",
  permission?: (id: ProviderId) => Promise<"allowed" | "source_disabled" | "source_config_unavailable">,
  internalSearch = false,
) {
  let active = 0,
    windowAt = 0,
    requests = 0;
  return async function handle(request: Request): Promise<Response> {
    if (request.method !== "POST") return jsonError("method_not_allowed", 405);
    const config = configuration(env(), kind);
    if (!config) return jsonError("node_unconfigured", 503);
    if (!mangaRequestMatchesConfiguredOrigin(request, config.siteOrigin, config.allowHttp))
      return jsonError("origin_rejected", 403);
    if (
      request.headers
        .get("Content-Type")
        ?.split(";")[0]
        .trim()
        .toLowerCase() !== "application/json"
    )
      return jsonError("json_required", 415);
    const now = Date.now();
    if (now - windowAt >= 60000) {
      windowAt = now;
      requests = 0;
    }
    // Whole searches have their own admission limit and deadline. Their observed
    // page reads still share this gateway's concurrency and the node's limits.
    if (active >= 4 || (!internalSearch && requests >= (kind === "image-bytes" ? 600 : 120)))
      return jsonError("gateway_busy", 429, undefined, 60_000);
    requests++;
    active++;
    const abort = new AbortController(),
      cancel = () => abort.abort(),
      timer = setTimeout(cancel, 15000);
    request.signal.addEventListener("abort", cancel, { once: true });
    if (request.signal.aborted) cancel();
    let response: Response | undefined;
    try {
      let input: unknown;
      try {
        input = await readBoundedJson(
          new Response(request.body),
          4096,
          abort.signal,
        );
      } catch {
        abort.signal.throwIfAborted();
        return jsonError("invalid_request", 400);
      }
      const parsed =
        kind === "search-document"
          ? parseNodeSearchPayload(input)
          : kind === "source-document"
            ? parseSourcePayload(input)
            : parseImagePayload(input);
      abort.signal.throwIfAborted();
      if (kind === "search-document" && !(LEGACY_PROVIDER_IDS as readonly string[]).includes(parsed.providerId)) return jsonError("operation_unavailable", 400);
      if (permission) {
        const decision = await permission(parsed.providerId);
        abort.signal.throwIfAborted();
        if (decision !== "allowed") return jsonError(decision, decision === "source_disabled" ? 403 : 503);
      }
      // Existing dedicated nodes keep their v2 Chinese search contract. v3 is
      // validated at admission and translated only for those six fixed sources.
      const wire = kind === "search-document" ? nodeSearchPayload(parsed.providerId, { ...(parsed as ReturnType<typeof parseNodeSearchPayload>).request, contentLanguage: undefined }) : input;
      response = await outbound(config.url, {
        method: "POST",
        body: JSON.stringify(wire),
        headers: {
          Authorization: "Bearer " + config.key,
          "Content-Type": "application/json",
          Accept: kind === "image-bytes" ? "image/*" : "application/json",
        },
        signal: abort.signal,
        redirect: "error",
        cache: "no-store",
        credentials: "omit",
      });
      if (!response.ok) {
        const status = response.status;
        let detail: { error?: string; upstreamStatus?: number } = {};
        try {
          detail = (await readBoundedJson(
            response,
            4096,
            abort.signal,
          )) as typeof detail;
        } catch {
          await response.body?.cancel().catch(() => {});
        }
        const known = [
          "source_parse_failed",
          "image_invalid",
          "image_too_large",
          "image_expired",
          "operation_unavailable",
          "invalid_request",
          "invalid_document",
          "empty_document",
          "response_budget",
        ];
        const error =
          status === 401
            ? "node_unauthorized"
            : status === 404
              ? "protocol_mismatch"
              : status === 429
                ? "upstream_rate_limited"
                : status === 504
                  ? "upstream_timeout"
                  : detail.error && known.includes(detail.error)
                    ? [
                        "invalid_document",
                        "empty_document",
                        "response_budget",
                      ].includes(detail.error)
                      ? "source_parse_failed"
                      : detail.error
                    : detail.error === "upstream_unavailable" && !Number.isInteger(detail.upstreamStatus)
                      ? "source_access_failed"
                    : status === 503
                      ? "node_unconfigured"
                      : "node_request_failed";
        return jsonError(
          error,
          status === 429 || status === 503 || status === 504
            ? status
            : status === 400
              ? 400
              : 502,
          Number.isInteger(detail.upstreamStatus)
            ? detail.upstreamStatus
            : undefined,
          status === 429 ? 60_000 : undefined,
        );
      }
      if (kind === "image-bytes") {
        const payload = parsed as ReturnType<typeof parseImagePayload>,
          index = response.headers.get("X-Manga-Page-Index"),
          count = response.headers.get("X-Manga-Page-Count");
        if (
          index !== String(payload.pageIndex) ||
          count !== String(payload.expectedPages)
        ) {
          await response.body?.cancel();
          return jsonError("source_parse_failed", 502);
        }
        const bytes = await readBoundedBytes(
            response,
            MANGA_IMAGE_LIMIT,
            abort.signal,
          ),
          format = imageFormat(bytes),
          contentType = response.headers
            .get("Content-Type")
            ?.split(";")[0]
            .trim()
            .toLowerCase();
        if (
          !format ||
          contentType !== (format === "jpeg" ? "image/jpeg" : `image/${format}`)
        )
          return jsonError("image_invalid", 502);
        return new Response(bytes as BodyInit, {
          headers: {
            ...headers,
            "Content-Type": contentType,
            "Content-Length": String(bytes.length),
            "X-Manga-Page-Index": index,
            "X-Manga-Page-Count": count,
          },
        });
      }
      if (
        response.headers
          .get("Content-Type")
          ?.split(";")[0]
          .trim()
          .toLowerCase() !== "application/json"
      ) {
        await response.body?.cancel();
        return jsonError("protocol_mismatch", 502);
      }
      const data = await readBoundedJson(
        response,
        MANGA_DOCUMENT_LIMIT * 6 + 4096,
        abort.signal,
      );
      const document =
        kind === "search-document"
          ? validateSearchDocument(
              data,
              (parsed as ReturnType<typeof parseNodeSearchPayload>).providerId,
              (parsed as ReturnType<typeof parseNodeSearchPayload>).request,
            )
          : validateSourceDocument(
              data,
              parsed as ReturnType<typeof parseSourcePayload>,
            );
      abort.signal.throwIfAborted();
      return new Response(JSON.stringify(document), { headers });
    } catch (error) {
      await response?.body?.cancel().catch(() => {});
      const invalid =
        error instanceof MangaRequestError &&
        ["INVALID_REQUEST", "INVALID_KEYWORD_LENGTH", "CONTENT_LANGUAGE_UNSUPPORTED"].includes(
          error.diagnostic.code,
        );
      return jsonError(
        request.signal.aborted
          ? "request_cancelled"
          : abort.signal.aborted
            ? "upstream_timeout"
            : invalid
              ? "invalid_request"
              : kind === "image-bytes" && error instanceof ResponseReadError
                ? error.kind === "limit" ? "image_too_large" : "image_invalid"
              : error instanceof MangaRequestError &&
                  error.diagnostic.code === "PROTOCOL_MISMATCH"
                ? "protocol_mismatch"
              : error instanceof MangaRequestError
                ? "node_request_failed"
                : "source_access_failed",
        request.signal.aborted
          ? 408
          : abort.signal.aborted
            ? 504
            : invalid
              ? 400
              : 502,
      );
    } finally {
      clearTimeout(timer);
      request.signal.removeEventListener("abort", cancel);
      abort.abort();
      active--;
    }
  };
}

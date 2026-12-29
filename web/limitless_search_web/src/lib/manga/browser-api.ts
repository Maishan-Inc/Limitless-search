import { CloudflareChallengeError, fetchSiteApi } from "../site-api";
import { MangaRequestError } from "./errors";
import { readBoundedJson } from "./node-protocol";
import type { ErrorCode, Operation, ProviderId } from "./types";

const gatewayErrors = {
  origin_rejected: "SITE_ORIGIN_REJECTED",
  captcha_failed: "SEARCH_CAPTCHA_FAILED",
  captcha_unavailable: "SEARCH_CAPTCHA_UNAVAILABLE",
  source_disabled: "SOURCE_DISABLED",
  source_config_unavailable: "SOURCE_CONFIG_UNAVAILABLE",
  source_access_failed: "ACCESS_FAILED",
  source_parse_failed: "PARSE_FAILED",
  node_unconfigured: "NODE_UNCONFIGURED",
  node_unauthorized: "NODE_UNAUTHORIZED",
  protocol_mismatch: "PROTOCOL_MISMATCH",
  invalid_request: "INVALID_REQUEST",
  operation_unavailable: "UNAVAILABLE",
  image_too_large: "IMAGE_TOO_LARGE",
  image_invalid: "INVALID_IMAGE",
  image_expired: "EXPIRED_IMAGE",
  geoip_blocking: "GEOIP_BLOCKING",
  maintenance: "MAINTENANCE",
  upstream_error: "UPSTREAM_ERROR",
  upstream_unauthorized: "UPSTREAM_UNAUTHORIZED",
  content_language_unsupported: "CONTENT_LANGUAGE_UNSUPPORTED",
} as const satisfies Record<string, ErrorCode>;

function isJson(response: Response) {
  return response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() === "application/json";
}

async function gatewayError(response: Response, id: ProviderId, op: Operation, signal: AbortSignal) {
  // Never use arbitrary HTML, exception text, or remote messages as user-facing diagnostics.
  const data = isJson(response) ? await readBoundedJson(response, 4096, signal).catch(() => null) : null;
  if (!response.bodyUsed) void response.body?.cancel().catch(() => {});
  const { error, upstreamStatus, retryAfterMs } = (data ?? {}) as Record<string, unknown>;
  const code = typeof error === "string" && Object.hasOwn(gatewayErrors, error) ? gatewayErrors[error as keyof typeof gatewayErrors]
    : response.status === 429 ? "RATE_LIMITED" : response.status === 504 ? "TIMEOUT"
    : response.status === 400 ? "INVALID_REQUEST" : "HTTP_ERROR";
  return new MangaRequestError(id, op, code, {
    httpStatus: typeof upstreamStatus === "number" && Number.isInteger(upstreamStatus) && upstreamStatus >= 100 && upstreamStatus <= 599 ? upstreamStatus : response.status,
    retryAfterMs: typeof retryAfterMs === "number" && Number.isFinite(retryAfterMs) && retryAfterMs > 0 ? Math.min(retryAfterMs, 300_000) : undefined,
  });
}

export async function loadMangaConfig(signal: AbortSignal, fetchImpl?: typeof fetch) {
  const response = await fetchSiteApi("/api/manga/config", { signal, headers: { Accept: "application/json" } }, fetchImpl);
  if ((response.status !== 200 && response.status !== 503) || !isJson(response)) {
    void response.body?.cancel().catch(() => {});
    throw new Error("Configuration unavailable");
  }
  const value = await readBoundedJson(response, 8192, signal);
  const state = (value as { policyState?: unknown } | null)?.policyState;
  if (response.status === 503 && state !== "invalid" && state !== "unavailable") {
    throw new Error("Configuration unavailable");
  }
  return value;
}

/** Only site gateways use this policy. The node and source transports stay separate. */
export async function postMangaApi(
  endpoint: `/api/manga/${string}`,
  payload: unknown,
  id: ProviderId,
  op: Operation,
  signal: AbortSignal,
  fetchImpl?: typeof fetch,
  searchHeaders?: { "X-Search-Ticket"?: string; "X-Manga-Search-Id"?: string },
) {
  if (!fetchImpl && typeof window === "undefined") throw new MangaRequestError(id, op, "UNAVAILABLE");
  signal.throwIfAborted();
  try {
    const response = await fetchSiteApi(endpoint, {
      method: "POST", body: JSON.stringify(payload), signal,
      headers: {
        "Content-Type": "application/json",
        Accept: op === "imageBytes" ? "image/*" : "application/json",
        ...searchHeaders,
      },
    }, fetchImpl);
    if (response.type === "opaque" || response.status === 0) throw new MangaRequestError(id, op, "ACCESS_FAILED");
    if (!response.ok) {
      const error = await gatewayError(response, id, op, signal);
      throw error;
    }
    if (op !== "imageBytes" && !isJson(response)) {
      void response.body?.cancel().catch(() => {});
      throw new MangaRequestError(id, op, "PROTOCOL_MISMATCH");
    }
    return response;
  } catch (error) {
    if (signal.aborted) throw new MangaRequestError(id, op, "CANCELLED");
    if (error instanceof CloudflareChallengeError) throw new MangaRequestError(id, op, "CLOUDFLARE_CHALLENGE", { httpStatus: error.status });
    throw error;
  }
}

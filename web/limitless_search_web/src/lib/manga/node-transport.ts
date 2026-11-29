import { MangaRequestError, normalizeError } from "./errors";
import {
  MANGA_DOCUMENT_LIMIT,
  MANGA_NODE_ENDPOINT,
  nodeSearchPayload,
  readBoundedJson,
  readBoundedBytes,
  ResponseReadError,
  validateSearchDocument,
  type MangaSearchDocument,
} from "./node-protocol";
import {
  MANGA_IMAGE_ENDPOINT,
  MANGA_IMAGE_LIMIT,
  MANGA_SOURCE_ENDPOINT,
  parseImagePayload,
  sourceDocumentRequest,
  sourceOperation,
  validateSourceDocument,
  type MangaImagePayload,
  type MangaSourceDocument,
  type MangaSourcePayload,
} from "./node-source-protocol";
import { imageFormat } from "./media";
import type { SearchParser } from "./transport";
import type {
  MangaAdapter,
  MangaImage,
  Operation,
  ProviderId,
  SearchRequest,
} from "./types";

export interface MangaNodeTransport {
  searchDocument(
    providerId: ProviderId,
    request: SearchRequest,
    signal: AbortSignal,
  ): Promise<MangaSearchDocument>;
}
export interface MangaSourceNodeTransport extends MangaNodeTransport {
  sourceDocument(
    payload: MangaSourcePayload,
    signal: AbortSignal,
  ): Promise<MangaSourceDocument>;
  imageBytes(
    payload: MangaImagePayload,
    signal: AbortSignal,
  ): Promise<{
    bytes: Uint8Array;
    contentType: string;
    format: NonNullable<MangaImage["format"]>;
  }>;
}

/** Same-origin gateway only; no node Key or arbitrary target URI is sent by browser code. */
export function createMangaNodeTransport(
  testFetch?: typeof fetch,
): MangaSourceNodeTransport {
  const guarded = async <T>(
    id: ProviderId,
    op: Operation,
    signal: AbortSignal,
    work: () => Promise<T>,
  ): Promise<T> => {
    try {
      signal.throwIfAborted();
      const result = await work();
      signal.throwIfAborted();
      return result;
    } catch (error) {
      if (signal.aborted) throw new MangaRequestError(id, op, "CANCELLED");
      const safe = normalizeError(error, id, op);
      throw new MangaRequestError(id, op, safe.code, {
        httpStatus: safe.httpStatus,
        retryAfterMs: safe.retryAfterMs,
      });
    }
  };
  const post = async (
    endpoint: string,
    payload: unknown,
    id: ProviderId,
    op: Operation,
    signal: AbortSignal,
  ): Promise<Response> => {
    if (!testFetch && typeof window === "undefined")
      throw new MangaRequestError(id, op, "UNAVAILABLE");
    const response = await (testFetch ?? globalThis.fetch)(endpoint, {
      method: "POST",
      body: JSON.stringify(payload),
      headers: {
        "Content-Type": "application/json",
        Accept: op === "imageBytes" ? "image/*" : "application/json",
      },
      signal,
      mode: "same-origin",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
    });
    if (response.type === "opaque" || response.status === 0)
      throw new MangaRequestError(id, op, "ACCESS_FAILED");
    if (!response.ok) {
      let data: { error?: string; upstreamStatus?: number; retryAfterMs?: number } = {};
      try {
        data = (await readBoundedJson(response, 4096, signal)) as typeof data;
      } catch {}
      const code = data.error;
      const error =
        code === "source_disabled" ? "SOURCE_DISABLED"
          : code === "source_config_unavailable" ? "SOURCE_CONFIG_UNAVAILABLE"
          : code === "node_unconfigured"
          ? "NODE_UNCONFIGURED"
          : code === "protocol_mismatch"
            ? "PROTOCOL_MISMATCH"
            : code === "node_unauthorized"
              ? "NODE_UNAUTHORIZED"
              : code === "origin_rejected" || code === "source_access_failed"
                ? "ACCESS_FAILED"
                : code === "source_parse_failed"
                  ? "PARSE_FAILED"
                  : code === "invalid_request"
                    ? "INVALID_REQUEST"
                    : code === "operation_unavailable"
                      ? "UNAVAILABLE"
                      : code === "image_too_large"
                        ? "IMAGE_TOO_LARGE"
                      : code === "image_invalid"
                        ? "INVALID_IMAGE"
                        : code === "image_expired"
                          ? "EXPIRED_IMAGE"
                          : response.status === 429
                            ? "RATE_LIMITED"
                            : response.status === 504
                              ? "TIMEOUT"
                              : "HTTP_ERROR";
      throw new MangaRequestError(id, op, error, {
        httpStatus: Number.isInteger(data.upstreamStatus)
          ? data.upstreamStatus
          : response.status,
        retryAfterMs: typeof data.retryAfterMs === "number" && Number.isFinite(data.retryAfterMs) && data.retryAfterMs > 0 ? Math.min(data.retryAfterMs, 300_000) : undefined,
      });
    }
    return response;
  };
  const json = async (
    response: Response,
    id: ProviderId,
    op: Operation,
    signal: AbortSignal,
  ): Promise<unknown> => {
    if (
      response.headers
        .get("Content-Type")
        ?.split(";")[0]
        .trim()
        .toLowerCase() !== "application/json"
    )
      throw new MangaRequestError(id, op, "PROTOCOL_MISMATCH");
    try {
      return await readBoundedJson(
        response,
        MANGA_DOCUMENT_LIMIT * 6 + 4096,
        signal,
      );
    } catch {
      throw new MangaRequestError(id, op, "PARSE_FAILED");
    }
  };
  return {
    async searchDocument(id, request, signal) {
      const payload = nodeSearchPayload(id, request);
      return guarded(id, "search", signal, async () =>
        validateSearchDocument(
          await json(
            await post(MANGA_NODE_ENDPOINT, payload, id, "search", signal),
            id,
            "search",
            signal,
          ),
          id,
          request,
        ),
      );
    },
    async sourceDocument(payload, signal) {
      sourceDocumentRequest(payload);
      const op = sourceOperation(payload.operation);
      return guarded(payload.providerId, op, signal, async () =>
        validateSourceDocument(
          await json(
            await post(
              MANGA_SOURCE_ENDPOINT,
              payload,
              payload.providerId,
              op,
              signal,
            ),
            payload.providerId,
            op,
            signal,
          ),
          payload,
        ),
      );
    },
    async imageBytes(input, signal) {
      const payload = parseImagePayload(input);
      return guarded(payload.providerId, "imageBytes", signal, async () => {
        const response = await post(
          MANGA_IMAGE_ENDPOINT,
          payload,
          payload.providerId,
          "imageBytes",
          signal,
        );
        if (
          response.headers.get("X-Manga-Page-Index") !==
            String(payload.pageIndex) ||
          response.headers.get("X-Manga-Page-Count") !==
            String(payload.expectedPages)
        )
          throw new MangaRequestError(
            payload.providerId,
            "imageBytes",
            "PARSE_FAILED",
          );
        let bytes: Uint8Array;
        try {
          bytes = await readBoundedBytes(response, MANGA_IMAGE_LIMIT, signal);
        } catch (error) {
          throw new MangaRequestError(
            payload.providerId,
            "imageBytes",
            error instanceof ResponseReadError && error.kind === "limit" ? "IMAGE_TOO_LARGE" : "INVALID_IMAGE",
          );
        }
        const contentType = response.headers.get("Content-Type") ?? "",
          format = imageFormat(bytes);
        if (
          !format ||
          contentType.split(";")[0].trim().toLowerCase() !==
            (format === "jpeg" ? "image/jpeg" : `image/${format}`)
        )
          throw new MangaRequestError(
            payload.providerId,
            "imageBytes",
            "INVALID_IMAGE",
          );
        return { bytes, contentType, format };
      });
    },
  };
}

export function createMangaNodeSearchAdapter(
  providerId: ProviderId,
  parse: SearchParser,
  transport: MangaNodeTransport = createMangaNodeTransport(),
): MangaAdapter {
  return {
    providerId,
    accessPath: "freeanime_manga_v2",
    async search(request, { signal }) {
      const result = await transport.searchDocument(
        providerId,
        request,
        signal,
      );
      try {
        const page = await parse(result.document, request);
        signal.throwIfAborted();
        return page;
      } catch (error) {
        if (signal.aborted)
          throw new MangaRequestError(providerId, "search", "CANCELLED");
        if (error instanceof MangaRequestError) throw error;
        throw new MangaRequestError(providerId, "search", "PARSE_FAILED");
      }
    },
  };
}

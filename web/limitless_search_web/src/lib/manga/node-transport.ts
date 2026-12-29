import { MangaRequestError, normalizeError } from "./errors";
import { postMangaApi } from "./browser-api";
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
  const json = async (
    response: Response,
    id: ProviderId,
    op: Operation,
    signal: AbortSignal,
  ): Promise<unknown> => {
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
            await postMangaApi(MANGA_NODE_ENDPOINT, payload, id, "search", signal, testFetch),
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
            await postMangaApi(
              MANGA_SOURCE_ENDPOINT,
              payload,
              payload.providerId,
              op,
              signal,
              testFetch,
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
        const response = await postMangaApi(
          MANGA_IMAGE_ENDPOINT,
          payload,
          payload.providerId,
          "imageBytes",
          signal,
          testFetch,
        );
        if (
          response.headers.get("X-Manga-Page-Index") !==
            String(payload.pageIndex) ||
          response.headers.get("X-Manga-Page-Count") !==
            String(payload.expectedPages)
        ) {
          void response.body?.cancel().catch(() => {});
          throw new MangaRequestError(payload.providerId, "imageBytes", "PARSE_FAILED");
        }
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

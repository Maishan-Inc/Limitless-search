import { MangaRequestError, normalizeError } from "./errors";
import { readBoundedBytes, ResponseReadError } from "./node-protocol";
import { MANGA_IMAGE_LIMIT } from "./node-source-protocol";
import {
  buildSearchRequest,
  MANGA_SOURCES,
  type BrowserRequest,
} from "./sources";
import type {
  MangaAdapter,
  Operation,
  ProviderId,
  SearchPage,
  SearchRequest,
} from "./types";

export interface BrowserTransport {
  text(
    providerId: ProviderId,
    operation: Operation,
    request: BrowserRequest,
    signal: AbortSignal,
  ): Promise<string>;
  bytes(
    providerId: ProviderId,
    url: string,
    signal: AbortSignal,
  ): Promise<{ bytes: Uint8Array; contentType: string }>;
}

async function boundedTextBytes(
  response: Response,
  limit: number,
  signal: AbortSignal,
): Promise<Uint8Array> {
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    for (;;) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      size += value.length;
      if (size > limit)
        throw new Error("Source text exceeds the response budget");
      chunks.push(value);
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    await reader.cancel().catch(() => {});
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

export function createBrowserTransport(
  testFetch?: typeof fetch,
): BrowserTransport {
  async function read<T>(
    providerId: ProviderId,
    operation: Operation,
    request: BrowserRequest,
    signal: AbortSignal,
    decode: (response: Response) => Promise<T>,
  ): Promise<T> {
    // Production transport must run in a normal browser. Injected fetch is for controlled tests.
    if (!testFetch && typeof window === "undefined")
      throw new MangaRequestError(providerId, operation, "UNAVAILABLE");
    const url = new URL(request.url);
    const origin = MANGA_SOURCES.find((s) => s.id === providerId)?.origin;
    const approvedConfig =
      providerId === "manhuagui" &&
      operation === "chapterImages" &&
      url.origin === "https://cf.mhgui.com" &&
      /^\/scripts\/config_[a-f\d]+\.js$/i.test(url.pathname) &&
      !url.search &&
      !url.hash;
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      (operation !== "imageBytes" && url.origin !== origin && !approvedConfig)
    )
      throw new MangaRequestError(providerId, operation, "INVALID_REQUEST");
    try {
      signal.throwIfAborted();
      const response = await (testFetch ?? globalThis.fetch)(url.href, {
        method: request.method,
        body: request.body,
        signal,
        mode: "cors",
        credentials: "omit",
        redirect: operation === "imageBytes" ? "follow" : "error",
        referrerPolicy: "no-referrer",
      });
      if (
        response.type === "opaque" ||
        response.type === "opaqueredirect" ||
        response.status === 0
      )
        throw new MangaRequestError(providerId, operation, "ACCESS_FAILED");
      if (
        operation !== "imageBytes" &&
        response.url &&
        new URL(response.url).origin !== url.origin
      )
        throw new MangaRequestError(providerId, operation, "ACCESS_FAILED");
      if (!response.ok) {
        const value = response.headers.get("retry-after");
        const delay =
          value && /^\d+$/.test(value)
            ? Number(value) * 1000
            : value
              ? Date.parse(value) - Date.now()
              : NaN;
        throw new MangaRequestError(
          providerId,
          operation,
          response.status === 429 ? "RATE_LIMITED" : "HTTP_ERROR",
          {
            httpStatus: response.status,
            ...(Number.isFinite(delay)
              ? { retryAfterMs: Math.min(Math.max(0, delay), 86_400_000) }
              : {}),
          },
        );
      }
      const data = await decode(response);
      signal.throwIfAborted();
      return data;
    } catch (error) {
      if (signal.aborted)
        throw new MangaRequestError(providerId, operation, "CANCELLED");
      const safe = normalizeError(error, providerId, operation);
      throw new MangaRequestError(providerId, operation, safe.code, {
        httpStatus: safe.httpStatus,
        retryAfterMs: safe.retryAfterMs,
      });
    }
  }
  return {
    text: (id, operation, request, signal) =>
      read(id, operation, request, signal, async (r) => {
        let bytes: Uint8Array;
        try {
          bytes = await boundedTextBytes(r, 2 << 20, signal);
        } catch {
          throw new MangaRequestError(id, operation, "PARSE_FAILED");
        }
        const declared = r.headers
          .get("content-type")
          ?.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1];
        const head = new TextDecoder().decode(bytes.slice(0, 4096));
        const encoding =
          declared ??
          head.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] ??
          "utf-8";
        try {
          return new TextDecoder(encoding, { fatal: true }).decode(bytes);
        } catch {
          throw new MangaRequestError(id, operation, "PARSE_FAILED");
        }
      }),
    bytes: (id, url, signal) =>
      read(id, "imageBytes", { url, method: "GET" }, signal, async (r) => {
        try { return { bytes: await readBoundedBytes(r, MANGA_IMAGE_LIMIT, signal), contentType: r.headers.get("content-type") ?? "" }; }
        catch (error) { throw new MangaRequestError(id, "imageBytes", error instanceof ResponseReadError && error.kind === "limit" ? "IMAGE_TOO_LARGE" : "INVALID_IMAGE"); }
      }),
  };
}

export type SearchParser = (
  body: string,
  request: SearchRequest,
) => SearchPage | Promise<SearchPage>;

/** No parser is installed by default: phase 03 must supply independently verified parsers. */
export function createBrowserSearchAdapter(
  providerId: ProviderId,
  parse: SearchParser,
  transport = createBrowserTransport(),
): MangaAdapter {
  return {
    providerId,
    async search(request, { signal }) {
      const body = await transport.text(
        providerId,
        "search",
        buildSearchRequest(providerId, request),
        signal,
      );
      try {
        return await parse(body, request);
      } catch (error) {
        if (error instanceof MangaRequestError) throw error;
        throw new MangaRequestError(providerId, "search", "PARSE_FAILED");
      }
    },
  };
}

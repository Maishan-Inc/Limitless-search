/** Built from the existing adapters for the dedicated node. Never import into UI. */
import { MangaRequestError } from "./errors";
import { imageFormat } from "./media";
import {
  MANGA_DOCUMENT_LIMIT,
  MANGA_NODE_PROTOCOL,
  readBoundedBytes,
} from "./node-protocol";
import {
  MANGA_IMAGE_LIMIT,
  parseImagePayload,
  parseSourcePayload,
  sourceDocumentRequest,
  sourceOperation,
  type MangaSourceDocument,
} from "./node-source-protocol";
import { createSourceAdapter } from "./providers/adapter";
import { chapterUrl, sourceOrigin } from "./providers/normalize";
import { chapterKey, LEGACY_PROVIDER_IDS, type ChapterImages, type ProviderId } from "./types";
import type { BrowserTransport } from "./transport";

const mime = (contentType: string) =>
  contentType.split(";")[0].trim().toLowerCase();
const sourceHeaders = () =>
  new Headers({
    Accept: "text/html,application/json,text/plain,*/*;q=0.5",
    "Accept-Encoding": "identity",
    "User-Agent":
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/156.0.0.0 Safari/537.36",
  });

export function createMangaNodeBackend(outbound: typeof fetch) {
  const imageReferrers = new Map<string, string>();
  const fetchSource = async (
    id: Parameters<BrowserTransport["text"]>[0],
    operation: Parameters<BrowserTransport["text"]>[1],
    request: Parameters<BrowserTransport["text"]>[2],
    signal: AbortSignal,
  ) => {
    const start = new URL(request.url),
      config =
        id === "manhuagui" &&
        start.origin === "https://cf.mhgui.com" &&
        /^\/scripts\/config_[a-f\d]{40}\.js$/i.test(start.pathname) &&
        !start.search;
    if (start.origin !== sourceOrigin(id) && !config)
      throw new MangaRequestError(id, operation, "INVALID_REQUEST");
    let target = start,
      method = request.method,
      body = request.body?.toString();
    for (let redirects = 0; ; redirects++) {
      signal.throwIfAborted();
      const headers = sourceHeaders();
      if (body !== undefined)
        headers.set("Content-Type", "application/x-www-form-urlencoded");
      const response = await outbound(target.href, {
        method,
        body,
        headers,
        signal,
        credentials: "omit",
        redirect: "manual",
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("Location");
        await response.body?.cancel().catch(() => {});
        if (!location || redirects >= 2)
          throw new MangaRequestError(id, operation, "ACCESS_FAILED");
        const next = new URL(location, target);
        if (
          next.origin !== start.origin ||
          next.username ||
          next.password ||
          next.hash
        )
          throw new MangaRequestError(id, operation, "ACCESS_FAILED");
        if (
          response.status === 303 ||
          ([301, 302].includes(response.status) && method === "POST")
        ) {
          method = "GET";
          body = undefined;
        }
        target = next;
        continue;
      }
      if (response.status !== 200) {
        await response.body?.cancel().catch(() => {});
        throw new MangaRequestError(
          id,
          operation,
          response.status === 429 ? "RATE_LIMITED" : "HTTP_ERROR",
          { httpStatus: response.status },
        );
      }
      return response;
    }
  };
  const text = async (
    id: Parameters<BrowserTransport["text"]>[0],
    operation: Parameters<BrowserTransport["text"]>[1],
    request: Parameters<BrowserTransport["text"]>[2],
    signal: AbortSignal,
  ) => {
    const response = await fetchSource(id, operation, request, signal),
      contentType = response.headers.get("Content-Type") ?? "";
    if (
      !/^(?:text\/(?:html|plain|javascript)|application\/(?:json|javascript|xhtml\+xml))(?:\s*;|$)/i.test(
        contentType,
      )
    ) {
      await response.body?.cancel().catch(() => {});
      throw new MangaRequestError(id, operation, "PARSE_FAILED");
    }
    let raw: Uint8Array;
    try {
      raw = await readBoundedBytes(response, MANGA_DOCUMENT_LIMIT, signal);
    } catch {
      throw new MangaRequestError(id, operation, "PARSE_FAILED");
    }
    let document: string;
    try {
      const encoding =
        contentType.match(/charset\s*=\s*["']?([^\s;"']+)/i)?.[1] ??
        new TextDecoder()
          .decode(raw.slice(0, 4096))
          .match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] ??
        "utf-8";
      document = new TextDecoder(encoding, { fatal: true }).decode(raw);
    } catch {
      throw new MangaRequestError(id, operation, "PARSE_FAILED");
    }
    if (!document.trim())
      throw new MangaRequestError(id, operation, "PARSE_FAILED");
    return { document, contentType };
  };
  const transport: BrowserTransport = {
    text: async (id, operation, request, signal) =>
      (await text(id, operation, request, signal)).document,
    bytes: async (id, url, signal) => {
      const target = new URL(url);
      if (
        target.protocol !== "https:" ||
        target.username ||
        target.password ||
        target.hash
      )
        throw new MangaRequestError(id, "imageBytes", "INVALID_REQUEST");
      const headers = sourceHeaders();
      headers.set("Accept", "image/*");
      const referer = imageReferrers.get(url);
      if (referer) headers.set("Referer", referer);
      const response = await outbound(target.href, {
        method: "GET",
        headers,
        credentials: "omit",
        redirect: "manual",
        signal,
      });
      if (response.status !== 200) {
        await response.body?.cancel().catch(() => {});
        throw new MangaRequestError(
          id,
          "imageBytes",
          response.status === 429 ? "RATE_LIMITED" : "HTTP_ERROR",
          { httpStatus: response.status },
        );
      }
      let bytes: Uint8Array;
      try {
        bytes = await readBoundedBytes(response, MANGA_IMAGE_LIMIT, signal);
      } catch {
        throw new MangaRequestError(id, "imageBytes", "INVALID_IMAGE");
      }
      return { bytes, contentType: response.headers.get("Content-Type") ?? "" };
    },
  };
  const adapters = new Map<ProviderId, ReturnType<typeof createSourceAdapter>>(
    LEGACY_PROVIDER_IDS.map((id) => [id, createSourceAdapter(id, { transport })]),
  );
  const chapters = new Map<
    string,
    { data: ChapterImages; expiresAt: number }
  >();
  return {
    async sourceDocument(
      input: unknown,
      signal: AbortSignal,
    ): Promise<MangaSourceDocument> {
      const p = parseSourcePayload(input),
        request = sourceDocumentRequest(p),
        response = await text(
          p.providerId,
          sourceOperation(p.operation),
          request,
          signal,
        );
      return {
        protocol: MANGA_NODE_PROTOCOL,
        providerId: p.providerId,
        operation: p.operation,
        sourceUrl: request.url,
        contentType: response.contentType,
        document: response.document,
        fetchedAt: new Date().toISOString(),
      };
    },
    async imageBytes(input: unknown, signal: AbortSignal) {
      const p = parseImagePayload(input),
        key = chapterKey(p),
        adapter = adapters.get(p.providerId)!;
      let entry = chapters.get(key);
      if (!entry || entry.expiresAt <= Date.now()) {
        const data = await adapter.chapterImages(p, { signal });
        if (
          data.completeness !== "complete" ||
          data.missingPageIndices.length ||
          data.expectedPages !== p.expectedPages
        )
          throw new MangaRequestError(
            p.providerId,
            "imageBytes",
            "PARSE_FAILED",
          );
        const expiry = Math.min(
          Date.now() + 30_000,
          ...data.images.map((image) =>
            image.address.expiresAt
              ? Date.parse(image.address.expiresAt)
              : Infinity,
          ),
        );
        entry = { data, expiresAt: expiry };
        chapters.set(key, entry);
        if (chapters.size > 8) chapters.delete(chapters.keys().next().value!);
        for (const image of data.images)
          imageReferrers.set(image.url, chapterUrl(p, p.providerId));
        while (imageReferrers.size > 40_000)
          imageReferrers.delete(imageReferrers.keys().next().value!);
      }
      if (entry.data.expectedPages !== p.expectedPages)
        throw new MangaRequestError(p.providerId, "imageBytes", "PARSE_FAILED");
      const image = entry.data.images.find((i) => i.pageIndex === p.pageIndex);
      if (!image)
        throw new MangaRequestError(p.providerId, "imageBytes", "PARSE_FAILED");
      // The only image URI used comes from a freshly parsed source chapter, never input.
      let result: Awaited<ReturnType<typeof adapter.imageBytes>>;
      try {
        result = await adapter.imageBytes(image, { signal });
      } catch (error) {
        chapters.delete(key);
        throw error;
      }
      const format = imageFormat(result.bytes);
      const contentType = format === "jpeg" ? "image/jpeg" : `image/${format}`;
      if (
        !format ||
        ![contentType, "application/octet-stream", ""].includes(
          mime(result.contentType),
        )
      )
        throw new MangaRequestError(
          p.providerId,
          "imageBytes",
          "INVALID_IMAGE",
        );
      return {
        ...result,
        contentType,
        pageIndex: p.pageIndex,
        expectedPages: p.expectedPages,
      };
    },
  };
}

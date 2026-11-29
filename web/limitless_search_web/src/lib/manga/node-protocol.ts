import { MangaRequestError } from "./errors";
import { isLanguage } from "../locale";
import { assertSearchLanguage, buildSearchRequest } from "./sources";
import { LEGACY_PROVIDER_IDS, PROVIDER_IDS, type ContentLanguage, type ProviderId, type SearchRequest } from "./types";

export const MANGA_NODE_PROTOCOL = "freeanime-manga-access/v2";
export const MANGA_SEARCH_PROTOCOL = "freeanime-manga-search/v3";
export const MANGA_SEARCH_ENDPOINT = "/api/manga/search";
export const MANGA_NODE_ENDPOINT = "/api/manga/search-document";
export const MANGA_DOCUMENT_LIMIT = 2 << 20;
export interface MangaSearchDocument {
  protocol: typeof MANGA_NODE_PROTOCOL | typeof MANGA_SEARCH_PROTOCOL;
  contentLanguage?: ContentLanguage;
  providerId: ProviderId;
  sourceUrl: string;
  contentType: string;
  document: string;
  fetchedAt: string;
}

export function nodeSearchPayload(
  providerId: ProviderId,
  request: SearchRequest,
) {
  if (!request || typeof request.keyword !== "string" || !request.keyword.trim() || !request.pagination) {
    throw new MangaRequestError(providerId, "search", "INVALID_REQUEST");
  }
  const language = assertSearchLanguage(providerId, request);
  if (request.pagination.kind === "cursor") {
    if (providerId !== "ganma" || typeof request.pagination.cursor !== "string" || request.pagination.cursor.length > 2048 || !/^[A-Za-z\d+/=_-]+$/.test(request.pagination.cursor) || request.pagination.pageSize !== undefined || Object.keys(request.parameters ?? {}).length) throw new MangaRequestError(providerId, "search", "INVALID_REQUEST");
  } else buildSearchRequest(providerId, request);
  if (
    request.keyword.trim().length > 100 ||
    /[\u0000-\u001f\u007f]/.test(request.keyword) ||
    (request.pagination.kind === "page" && request.pagination.page > 1000)
  )
    throw new MangaRequestError(providerId, "search", "INVALID_REQUEST");
  return {
    protocol: request.contentLanguage === undefined && (LEGACY_PROVIDER_IDS as readonly string[]).includes(providerId) ? MANGA_NODE_PROTOCOL : MANGA_SEARCH_PROTOCOL,
    ...(request.contentLanguage === undefined && (LEGACY_PROVIDER_IDS as readonly string[]).includes(providerId) ? {} : { contentLanguage: language }),
    providerId,
    keyword: request.keyword.trim(),
    pagination: request.pagination,
  };
}

export function parseNodeSearchPayload(input: unknown): {
  providerId: ProviderId;
  request: SearchRequest;
} {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new MangaRequestError("tuku", "search", "INVALID_REQUEST");
  const value = input as Record<string, unknown>;
  const providerId = PROVIDER_IDS.includes(value.providerId as ProviderId)
    ? (value.providerId as ProviderId)
    : "tuku";
  if (
    !PROVIDER_IDS.includes(value.providerId as ProviderId) ||
    ![MANGA_NODE_PROTOCOL, MANGA_SEARCH_PROTOCOL].includes(value.protocol as typeof MANGA_NODE_PROTOCOL) ||
    (value.protocol === MANGA_NODE_PROTOCOL && (!(LEGACY_PROVIDER_IDS as readonly string[]).includes(providerId) || value.contentLanguage !== undefined)) ||
    (value.protocol === MANGA_SEARCH_PROTOCOL && !isLanguage(value.contentLanguage)) ||
    Object.keys(value).some(
      (k) => !["protocol", "providerId", "keyword", "pagination", ...(value.protocol === MANGA_SEARCH_PROTOCOL ? ["contentLanguage"] : [])].includes(k),
    )
  )
    throw new MangaRequestError(providerId, "search", "INVALID_REQUEST");
  const page = value.pagination;
  if (
    typeof value.keyword !== "string" ||
    !page ||
    typeof page !== "object" ||
    Array.isArray(page) ||
    Object.keys(page).some((k) => !["kind", "page", "cursor"].includes(k)) ||
    ((page as Record<string, unknown>).kind === "page" && Object.hasOwn(page, "cursor")) ||
    ((page as Record<string, unknown>).kind === "cursor" && Object.hasOwn(page, "page"))
  )
    throw new MangaRequestError(providerId, "search", "INVALID_REQUEST");
  const request = { keyword: value.keyword, pagination: page, ...(value.protocol === MANGA_SEARCH_PROTOCOL ? { contentLanguage: value.contentLanguage } : {}) } as SearchRequest;
  nodeSearchPayload(providerId, request);
  return { providerId, request };
}

export function validateSearchDocument(
  value: unknown,
  providerId: ProviderId,
  request: SearchRequest,
): MangaSearchDocument {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new MangaRequestError(providerId, "search", "PARSE_FAILED");
  const data = value as Record<string, unknown>;
  const expected = nodeSearchPayload(providerId, request);
  const legacyChinese = data.protocol === MANGA_NODE_PROTOCOL && (LEGACY_PROVIDER_IDS as readonly string[]).includes(providerId) && (request.contentLanguage ?? "zh") === "zh";
  if (data.protocol !== expected.protocol && !legacyChinese)
    throw new MangaRequestError(providerId, "search", "PROTOCOL_MISMATCH");
  if (
    data.providerId !== providerId ||
    (data.protocol === MANGA_NODE_PROTOCOL && data.contentLanguage !== undefined) ||
    (data.protocol === MANGA_SEARCH_PROTOCOL && data.contentLanguage !== expected.contentLanguage) ||
    data.sourceUrl !== buildSearchRequest(providerId, request).url ||
    typeof data.document !== "string" ||
    !data.document.trim() ||
    new TextEncoder().encode(data.document).length > MANGA_DOCUMENT_LIMIT * 3 ||
    typeof data.contentType !== "string" ||
    !/^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(
      data.contentType,
    ) ||
    typeof data.fetchedAt !== "string" ||
    !Number.isFinite(Date.parse(data.fetchedAt))
  )
    throw new MangaRequestError(providerId, "search", "PARSE_FAILED");
  // Reconstruct approved fields: node messages, cookies, and arbitrary extras are discarded.
  return {
    protocol: expected.protocol as MangaSearchDocument["protocol"],
    ...(expected.protocol === MANGA_SEARCH_PROTOCOL ? { contentLanguage: expected.contentLanguage } : {}),
    providerId,
    sourceUrl: data.sourceUrl as string,
    contentType: data.contentType,
    document: data.document,
    fetchedAt: data.fetchedAt,
  };
}

export class ResponseReadError extends Error {
  constructor(readonly kind: "limit" | "length") { super(kind); this.name = "ResponseReadError"; }
}

export async function readBoundedBytes(
  response: Response,
  limit: number,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  signal?.throwIfAborted();
  if (!response.body) throw new Error("Missing response body");
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const rawLength = response.headers.get("Content-Length");
    if (rawLength !== null && (!/^\d+$/.test(rawLength) || !Number.isSafeInteger(Number(rawLength)))) throw new ResponseReadError("length");
    // Fetch exposes decoded bytes for compressed responses; that wire length is not a decoded length.
    const encoded = response.headers.get("Content-Encoding");
    const declared = rawLength !== null && (!encoded || encoded === "identity") ? Number(rawLength) : undefined;
    if (declared !== undefined && declared > limit) throw new ResponseReadError("limit");
    signal?.throwIfAborted();
    for (;;) {
      const { value, done } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      size += value.length;
      if (size > limit) throw new ResponseReadError("limit");
      chunks.push(value);
    }
    if (declared !== undefined && declared !== size) throw new ResponseReadError("length");
  } finally {
    signal?.removeEventListener("abort", cancel);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

export async function readBoundedJson(
  response: Response,
  limit: number,
  signal?: AbortSignal,
): Promise<unknown> {
  return JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(
      await readBoundedBytes(response, limit, signal),
    ),
  );
}

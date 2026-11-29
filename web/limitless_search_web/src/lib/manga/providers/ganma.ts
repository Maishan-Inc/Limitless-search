import { mangaError, MangaRequestError } from "../errors";
import { assertSearchLanguage } from "../sources";
import type { MangaItem, SearchPage, SearchRequest } from "../types";
import { document, findAll, rawText, tag } from "./html";
import { safeUrl } from "./normalize";
import { directSearchMatch, optionalAuthors, uniqueSearchItems } from "./search-utils";

export interface GanmaConnection {
  __typename: "SearchComicResultsConnection";
  total: { value: number; relation: "EQUAL" | "GTE" };
  pageInfo: { endCursor: string | null; hasNextPage: boolean };
  edges: { node: { __typename: "Magazine"; magazineId: string; alias?: string | null; title: string; authorName?: string; description?: string; todaysJacketImageURL?: string } }[];
}
function flightJson(flight: string, id: string): unknown {
  const line = flight.split("\n").find(line => line.startsWith(`${id}:`));
  if (!line) throw new Error("Missing Flight record");
  return JSON.parse(line.slice(id.length + 1));
}
/** Decode data records only. Never execute Next scripts or evaluate the Flight stream. */
export function ganmaConnection(body: string, mode: "html" | "action" = "html"): GanmaConnection {
  try {
    let flight = body;
    if (mode === "html") {
      const root = document(body, "ganma", "search");
      flight = findAll(root, n => tag(n) === "script").map(n => {
        const match = rawText(n).trim().match(/^self\.__next_f\.push\((\[[\s\S]*\])\);?$/);
        if (!match) return "";
        const record: unknown = JSON.parse(match[1]);
        return Array.isArray(record) && record[0] === 1 && typeof record[1] === "string" ? record[1] : "";
      }).join("");
    }
    const reference = mode === "html" ? flight.match(/"searchResultPromise":"\$@([a-f\d]+)"/)?.[1] : (flightJson(flight, "0") as { a?: string }).a?.match(/^\$@([a-f\d]+)$/)?.[1];
    if (!reference) throw new Error("Missing search promise");
    const value = flightJson(flight, reference) as GanmaConnection;
    if ((value as unknown as { __typename?: string }).__typename === "SearchComicQueryIsOverMaxLengthError") throw new MangaRequestError("ganma", "search", "INVALID_REQUEST");
    if (value.__typename !== "SearchComicResultsConnection" || !Number.isSafeInteger(value.total?.value) || value.total.value < 0 || !["EQUAL", "GTE"].includes(value.total.relation) || !Array.isArray(value.edges) || !value.pageInfo || typeof value.pageInfo.hasNextPage !== "boolean" || !(value.pageInfo.endCursor === null || typeof value.pageInfo.endCursor === "string")) throw new Error("Invalid connection");
    if (value.pageInfo.hasNextPage !== (typeof value.pageInfo.endCursor === "string" && value.pageInfo.endCursor.length > 0) || (value.total.value === 0 && value.edges.length) || (value.total.value > 0 && !value.edges.length)) throw new Error("Inconsistent connection");
    return value;
  } catch (error) {
    if (error instanceof MangaRequestError) throw error;
    throw new MangaRequestError("ganma", "search", "PARSE_FAILED");
  }
}
export function parseGanmaSearch(body: string, request: SearchRequest, mode: "html" | "action" = "html"): SearchPage {
  const contentLanguage = assertSearchLanguage("ganma", request);
  const connection = ganmaConnection(body, mode);
  const items = uniqueSearchItems(connection.edges.map(({ node }) => {
    if (node?.__typename !== "Magazine" || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(node.magazineId) || typeof node.title !== "string" || !node.title.trim() || (node.alias != null && !/^[\w-]{1,200}$/.test(node.alias))) throw new MangaRequestError("ganma", "search", "PARSE_FAILED");
    const cover = typeof node.todaysJacketImageURL === "string" ? safeUrl(node.todaysJacketImageURL, "https://ganma.jp") : undefined;
    return { providerId: "ganma", contentLanguage, itemId: node.magazineId, sourceId: node.magazineId, title: node.title.trim(), sourceUrl: `https://ganma.jp/web/magazine/${node.alias || node.magazineId}`, ...(cover ? { coverUrl: cover } : {}), ...(typeof node.authorName === "string" ? optionalAuthors(node.authorName) : {}), ...(typeof node.description === "string" && node.description.trim() ? { summary: node.description.trim() } : {}) } satisfies MangaItem;
  }));
  const cursor = connection.pageInfo.endCursor;
  if (cursor && (cursor.length > 2048 || !/^[A-Za-z\d+/=_-]+$/.test(cursor))) throw new MangaRequestError("ganma", "search", "PARSE_FAILED");
  const relatedMatches = items.some(item => !directSearchMatch(item, request.keyword));
  return { providerId: "ganma", contentLanguage, items, match: "source_search", strategy: "source_keyword", relatedMatches, ...(items.length && !items.some(item => directSearchMatch(item, request.keyword)) ? { warnings: [mangaError("ganma", "search", "SEARCH_MATCH_UNVERIFIED")] } : {}), pagination: { current: request.pagination, next: cursor ? { kind: "cursor", cursor } : null, hasMore: connection.pageInfo.hasNextPage, ...(connection.total.relation === "EQUAL" ? { totalItems: connection.total.value } : {}) } };
}

import { PROVIDER_IDS, type ProviderId } from "./types";
export type MangaResultSort = "source" | "title" | "updated";
export interface MangaSearchDisplay {
  mode: "sources" | "groups";
  sort: MangaResultSort;
  /** null shows all searched sources; [] deliberately shows none. */
  providers: readonly ProviderId[] | null;
}
export function parseMangaSearchDisplay(params: URLSearchParams, searched: readonly ProviderId[] = PROVIDER_IDS): MangaSearchDisplay {
  return {
    mode: params.get("resultView") === "groups" ? "groups" : "sources",
    sort: params.get("resultSort") === "title" ? "title" : params.get("resultSort") === "updated" ? "updated" : "source",
    providers: params.has("resultSources") ? PROVIDER_IDS.filter(id => searched.includes(id) && (params.get("resultSources") ?? "").split(",").includes(id)) : null,
  };
}
/** Add display preferences without rewriting query, page-chain, sid or chapter context. */
export function mangaSearchDisplayParams(params: URLSearchParams, display: MangaSearchDisplay): URLSearchParams {
  const next = new URLSearchParams(params);
  if (display.mode === "groups") next.set("resultView", "groups"); else next.delete("resultView");
  if (display.sort !== "source") next.set("resultSort", display.sort); else next.delete("resultSort");
  if (display.providers === null) next.delete("resultSources"); else next.set("resultSources", PROVIDER_IDS.filter(id => display.providers!.includes(id)).join(","));
  return next;
}
/** Preserve display fields on the existing search/detail/reader return links. */
export function preserveMangaSearchDisplay(query: string, existing: URLSearchParams): string {
  return mangaSearchDisplayParams(new URLSearchParams(query), parseMangaSearchDisplay(existing)).toString();
}

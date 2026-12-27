import { MangaSearchClient } from "./client";
import { errorState, mangaError } from "./errors";
import { SEARCH_RESTORE_PAGE_LIMIT, type MangaSearchContext } from "./routes";
import { searchContentLanguage } from "./sources";
import { createMangaSearchId } from "./search-id";
import type { ProviderId, SourceSearchResult, PageRequest } from "./types";

/** UI orchestration only: sessions, queue, cancellation and cache belong to MangaSearchClient. */
export class MangaSearchController {
  private generation = 0;
  private context?: MangaSearchContext;
  private searchId = "";
  private sessions = new Map<ProviderId, ReturnType<MangaSearchClient["createSession"]>>();
  private attempts = new Map<ProviderId, number>();
  private results: Partial<Record<ProviderId, SourceSearchResult>> = {};
  constructor(private readonly client: MangaSearchClient, private readonly publish: (results: Partial<Record<ProviderId, SourceSearchResult>>) => void, private readonly fullSearch = false, private readonly searchTicket?: string) {}

  private emit() { this.publish(structuredClone(this.results)); }
  cancel() {
    this.generation++;
    for (const session of this.sessions.values()) session.cancel();
    for (const result of Object.values(this.results)) if (result.state === "loading") result.state = "cancelled";
    this.emit();
  }
  /** Restore a history draft without retaining the previous query's result status. */
  clear() {
    this.cancel();
    this.context = undefined;
    this.results = {};
    this.emit();
  }
  start(context: MangaSearchContext): Promise<void> {
    this.cancel();
    this.searchId = createMangaSearchId();
    const language = searchContentLanguage(context);
    const routed = { ...context, contentLanguage: language, providers: this.client.searchProviders(language, context.providers) };
    this.context = structuredClone(routed);
    this.results = {};
    for (const id of routed.providers) this.results[id] = { providerId: id, state: "loading", fromCache: false };
    this.emit();
    return Promise.all(routed.providers.map(id => this.load(id))).then(() => {});
  }
  load(id: ProviderId, target?: number): Promise<void> {
    const context = this.context;
    if (!context?.providers.includes(id)) return Promise.resolve();
    const pageCount = this.fullSearch ? 1 : target ?? context.pages[id] ?? 1;
    context.pages[id] = pageCount;
    const generation = this.generation;
    const attempt = (this.attempts.get(id) ?? 0) + 1;
    this.attempts.set(id, attempt);
    let session = this.sessions.get(id);
    if (!session) { session = this.client.createSession(); this.sessions.set(id, session); }
    session.cancel();
    this.results[id] = { ...this.results[id], providerId: id, state: "loading", error: undefined, fromCache: false };
    this.emit();
    const current = () => generation === this.generation && attempt === this.attempts.get(id);
    const fail = (code: "INVALID_REQUEST" | "UNAVAILABLE" | "INVALID_KEYWORD_LENGTH") => {
      const error = mangaError(id, "search", code);
      if (current()) { this.results[id] = { ...this.results[id], providerId: id, state: errorState(error), error, fromCache: false }; this.emit(); }
    };
    if (!this.fullSearch && id === "dumanwu" && (context.keyword.length < 2 || context.keyword.length > 12)) { fail("INVALID_KEYWORD_LENGTH"); return Promise.resolve(); }
    if (!Number.isSafeInteger(pageCount) || pageCount < 1 || pageCount > SEARCH_RESTORE_PAGE_LIMIT) { fail("INVALID_REQUEST"); return Promise.resolve(); }
    return (async () => {
      let page: PageRequest = { kind: "page", page: 1 };
      const visited = new Set<string>();
      for (let index = 1; index <= pageCount; index++) {
        if (!current()) return;
        const key = JSON.stringify(page);
        if (visited.has(key)) { fail("UNAVAILABLE"); return; }
        visited.add(key);
        const handle = session.search([id], { keyword: context.keyword, contentLanguage: searchContentLanguage(context), pagination: page, searchId: this.searchId, searchTicket: this.searchTicket });
        const snapshot = await handle.done;
        if (!current() || !session.isCurrent(handle.sequence)) return;
        const result = snapshot.sources[id]!;
        if (!result.data || index === pageCount) {
          // Keep the previously visible page when next/retry fails, with an explicit error.
          this.results[id] = { ...result, data: result.data ?? this.results[id]?.data, displayedPage: result.data ? index : this.results[id]?.displayedPage };
          this.emit();
          return;
        }
        if (!result.data.pagination.next) { fail("UNAVAILABLE"); return; }
        page = result.data.pagination.next;
      }
    })();
  }
}

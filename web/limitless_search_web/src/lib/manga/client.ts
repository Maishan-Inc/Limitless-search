import { SearchCache, searchCacheKey } from "./cache";
import { errorState, MangaRequestError, normalizeError } from "./errors";
import { assertSearchLanguage, sourceSupportsLanguage, searchContentLanguage } from "./sources";
import type { MangaDiagnostics } from "./capabilities";
import type { MangaSourceAccess } from "./source-settings-store";
import type { ContentLanguage, MangaAdapter, ProviderId, RequestState, SearchPage, SearchRequest, SearchSnapshot, SourceSearchResult } from "./types";

export class MangaRequestSemaphore {
  private active = 0;
  private readonly queue: (() => void)[] = [];
  constructor(private readonly limit: number) {}
  stats() { return { active: this.active, queued: this.queue.length }; }
  acquire(signal: AbortSignal): Promise<() => void> {
    return new Promise((resolve, reject) => {
      const abort = () => {
        const index = this.queue.indexOf(grant);
        if (index >= 0) this.queue.splice(index, 1);
        reject(signal.reason);
      };
      const grant = () => {
        signal.removeEventListener("abort", abort);
        if (signal.aborted) { reject(signal.reason); return; }
        this.active++;
        let released = false;
        resolve(() => {
          if (released) return;
          released = true;
          this.active--;
          this.queue.shift()?.();
        });
      };
      if (signal.aborted) { reject(signal.reason); return; }
      signal.addEventListener("abort", abort, { once: true });
      if (this.active < this.limit) grant(); else this.queue.push(grant);
    });
  }
}

/** Bound even adapters that accidentally ignore AbortSignal; late data is discarded. */
function abortable<T>(work: () => Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) { abort(); return; }
    signal.addEventListener("abort", abort, { once: true });
    Promise.resolve().then(() => { signal.throwIfAborted(); return work(); }).then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

function validateRequest(request: SearchRequest, providerId: ProviderId): void {
  const page = request?.pagination;
  const values = Object.values(request?.parameters ?? {});
  const validValue = (v: unknown) => v === null || typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) || (Array.isArray(v) && v.every(s => typeof s === "string"));
  if (typeof request?.keyword !== "string" || !request.keyword.trim() || !page ||
    !(page.kind === "page" ? Number.isSafeInteger(page.page) && page.page > 0 : page.kind === "cursor" && (page.cursor === null || typeof page.cursor === "string")) ||
    (page.pageSize !== undefined && (!Number.isSafeInteger(page.pageSize) || page.pageSize < 1)) || !values.every(validValue)) {
    throw new MangaRequestError(providerId, "search", "INVALID_REQUEST");
  }
  assertSearchLanguage(providerId, request);
}

export function validateSearchPage(data: SearchPage, providerId: ProviderId, language: ContentLanguage): void {
  const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
  const page = (value: unknown): boolean => object(value) &&
    (value.kind === "page" ? Number.isSafeInteger(value.page) && (value.page as number) > 0 : value.kind === "cursor" && (value.cursor === null || typeof value.cursor === "string")) &&
    (value.pageSize === undefined || (Number.isSafeInteger(value.pageSize) && (value.pageSize as number) > 0));
  if (!data || data.providerId !== providerId || !Array.isArray(data.items) || !data.pagination ||
    ![true, false, "unknown"].includes(data.pagination.hasMore) || !["source_search", "suggestion"].includes(data.match) ||
    !page(data.pagination.current) || (data.pagination.next !== null && !page(data.pagination.next)) ||
    (data.pagination.totalItems !== undefined && (!Number.isSafeInteger(data.pagination.totalItems) || data.pagination.totalItems < 0)) ||
    (data.contentLanguage !== undefined && data.contentLanguage !== language) ||
    data.items.some(item => !object(item) || item.providerId !== providerId || (item.contentLanguage ?? "zh") !== language || typeof item.itemId !== "string" || !item.itemId || typeof item.title !== "string" || !item.title.trim() || typeof item.sourceUrl !== "string" ||
      (item.coverUrl !== undefined && typeof item.coverUrl !== "string") || (item.summary !== undefined && typeof item.summary !== "string") || (item.sourceId !== undefined && typeof item.sourceId !== "string") ||
      (item.authors !== undefined && (!Array.isArray(item.authors) || item.authors.some(author => typeof author !== "string")))) ||
    (data.warnings !== undefined && (!Array.isArray(data.warnings) || data.warnings.some(warning => !object(warning) || warning.providerId !== providerId || warning.operation !== "search"))) ||
    new Set(data.items.map(item => item.itemId)).size !== data.items.length) {
    throw new MangaRequestError(providerId, "search", "PARSE_FAILED");
  }
}

interface InFlight { searchId?: string; controller: AbortController; users: number; promise: Promise<SourceSearchResult> }
export interface SearchClientOptions {
  adapters?: readonly MangaAdapter[];
  concurrency?: number;
  timeoutMs?: number;
  cache?: SearchCache;
  now?: () => number;
  diagnostics?: MangaDiagnostics;
  sourceAccess?: MangaSourceAccess;
}

export class MangaSearchClient {
  private readonly adapters = new Map<ProviderId, MangaAdapter>();
  private readonly inFlight = new Map<string, InFlight>();
  private readonly semaphore: MangaRequestSemaphore;
  private readonly timeoutMs: number;
  private readonly cache: SearchCache;
  private readonly now: () => number;
  private readonly diagnostics?: MangaDiagnostics;
  private readonly sourceAccess?: MangaSourceAccess;

  constructor(options: SearchClientOptions = {}) {
    const concurrency = options.concurrency ?? 3;
    this.timeoutMs = options.timeoutMs ?? 12_000;
    if (!Number.isSafeInteger(concurrency) || concurrency < 1 || !Number.isFinite(this.timeoutMs) || this.timeoutMs <= 0) throw new RangeError("Invalid request limits");
    this.semaphore = new MangaRequestSemaphore(concurrency);
    this.cache = options.cache ?? new SearchCache();
    this.now = options.now ?? Date.now;
    this.diagnostics = options.diagnostics;
    this.sourceAccess = options.sourceAccess;
    for (const adapter of options.adapters ?? []) {
      if (this.adapters.has(adapter.providerId)) throw new Error("Duplicate manga adapter");
      this.adapters.set(adapter.providerId, adapter);
    }
  }

  private failure(providerId: ProviderId, error: unknown): SourceSearchResult {
    const diagnostic = normalizeError(error, providerId, "search");
    return { providerId, state: errorState(diagnostic), error: diagnostic, completedAt: new Date(this.now()).toISOString(), fromCache: false };
  }

  private async run(providerId: ProviderId, request: SearchRequest, key: string, controller: AbortController): Promise<SourceSearchResult> {
    let release: (() => void) | undefined;
    const attempt = this.diagnostics?.begin(providerId, "search");
    // The per-source deadline includes queue time and parsing, not just response headers.
    const timer = setTimeout(() => controller.abort(new MangaRequestError(providerId, "search", "TIMEOUT")), this.timeoutMs);
    try {
      release = await this.semaphore.acquire(controller.signal);
      const adapter = this.adapters.get(providerId);
      if (!adapter) throw new MangaRequestError(providerId, "search", "UNCONFIGURED");
      const data = await abortable(() => adapter.search(request, { signal: controller.signal }), controller.signal);
      controller.signal.throwIfAborted();
      validateSearchPage(data, providerId, searchContentLanguage(request));
      // Rebuild warning messages to avoid leaking raw parser/server messages.
      const safe = structuredClone(data);
      safe.contentLanguage = searchContentLanguage(request);
      safe.items = safe.items.map(item => ({ ...item, contentLanguage: safe.contentLanguage }));
      if (safe.warnings) safe.warnings = safe.warnings.map(w => normalizeError(new MangaRequestError(providerId, "search", w.code), providerId, "search"));
      const completedAt = new Date(this.now()).toISOString();
      this.cache.set(key, safe, completedAt);
      this.diagnostics?.record(providerId, "search", safe.warnings?.length ? "partial" : safe.items.length ? "success" : "empty", undefined, attempt);
      return { providerId, state: safe.warnings?.length ? "partial" : safe.items.length ? "success" : "empty", data: safe, completedAt, fromCache: false };
    } catch (error) {
      const result = this.failure(providerId, controller.signal.aborted ? controller.signal.reason : error);
      if (request.searchId && (result.error?.code === "CLOUDFLARE_CHALLENGE" || result.error?.code === "SITE_ORIGIN_REJECTED")) {
        // Remove queued siblings before releasing this slot. Other submissions remain independent.
        for (const other of this.inFlight.values()) {
          if (other.searchId === request.searchId && other.controller !== controller) other.controller.abort();
        }
      }
      this.diagnostics?.record(providerId, "search", result.state, result.error, attempt);
      return result;
    } finally {
      clearTimeout(timer);
      release?.();
    }
  }

  searchSource(providerId: ProviderId, request: SearchRequest, signal?: AbortSignal): Promise<SourceSearchResult> {
    if (this.sourceAccess) return this.sourceAccess.run(providerId, "search", signal ?? new AbortController().signal, inner => this.searchAllowedSource(providerId, request, inner)).catch(error => this.failure(providerId, error));
    return this.searchAllowedSource(providerId, request, signal);
  }
  private searchAllowedSource(providerId: ProviderId, request: SearchRequest, signal?: AbortSignal): Promise<SourceSearchResult> {
    const cancelled = () => this.failure(providerId, new MangaRequestError(providerId, "search", "CANCELLED"));
    if (signal?.aborted) return Promise.resolve(cancelled());
    try { validateRequest(request, providerId); } catch (error) { return Promise.resolve(this.failure(providerId, error)); }
    const normalized = structuredClone({ ...request, keyword: request.keyword.trim(), contentLanguage: searchContentLanguage(request) });
    // A search ID groups only the routes of one submission. Never put the single-use ticket in a cache key.
    const key = JSON.stringify([this.adapters.get(providerId)?.accessPath ?? 'source_direct', normalized.searchId, searchCacheKey(providerId, normalized)]);
    const cached = this.cache.getRecord(key);
    if (cached) return Promise.resolve({ providerId, state: cached.data.warnings?.length ? "partial" : cached.data.items.length ? "success" : "empty", data: cached.data, completedAt: cached.fetchedAt, fromCache: true });
    let entry = this.inFlight.get(key);
    // A new session must not subscribe to work aborted by its final previous user.
    if (entry?.controller.signal.aborted) entry = undefined;
    if (!entry) {
      const controller = new AbortController();
      entry = { searchId: normalized.searchId, controller, users: 0, promise: this.run(providerId, normalized, key, controller) };
      this.inFlight.set(key, entry);
      const created = entry;
      void entry.promise.then(() => { if (this.inFlight.get(key) === created) this.inFlight.delete(key); });
    }
    const shared = entry;
    shared.users++;
    return new Promise(resolve => {
      let settled = false;
      const finish = (result: SourceSearchResult) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", abort);
        shared.users--;
        resolve(structuredClone(result));
      };
      const abort = () => {
        finish(cancelled());
        if (shared.users === 0) {
          if (this.inFlight.get(key) === shared) this.inFlight.delete(key);
          shared.controller.abort(new MangaRequestError(providerId, "search", "CANCELLED"));
        }
      };
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) abort();
      void shared.promise.then(finish);
    });
  }

  createSession(): MangaSearchSession { return new MangaSearchSession(this); }
  searchProviders(language: ContentLanguage, selected: readonly ProviderId[]): ProviderId[] {
    return [...new Set(selected)].filter(id => sourceSupportsLanguage(id, language) && this.adapters.has(id));
  }
  clearCache(): void { this.cache.clear(); }
}

export function aggregateState(results: readonly SourceSearchResult[]): RequestState {
  if (!results.length) return "empty";
  if (results.some(r => r.state === "loading")) return "loading";
  const readable = results.filter(r => r.data !== undefined);
  if (readable.length && (readable.length < results.length || results.some(r => r.state === "partial"))) return "partial";
  if (readable.length === results.length) return readable.some(r => r.data!.items.length) ? "success" : "empty";
  if (results.every(r => r.state === results[0].state)) return results[0].state;
  return "access_failed";
}

/** One session per search UI; independent sessions share transport/cache, not sequence IDs. */
export class MangaSearchSession {
  private sequence = 0;
  private controller?: AbortController;
  constructor(private readonly client: MangaSearchClient) {}
  isCurrent(sequence: number): boolean { return sequence === this.sequence; }
  cancel(): void {
    this.sequence++;
    this.controller?.abort();
    this.controller = undefined;
  }
  search(providers: readonly ProviderId[], request: SearchRequest, onUpdate?: (snapshot: SearchSnapshot) => void): { sequence: number; done: Promise<SearchSnapshot>; cancel: () => void } {
    this.cancel();
    const sequence = this.sequence;
    const controller = new AbortController();
    this.controller = controller;
    const sources: SearchSnapshot["sources"] = {};
    const ids = [...new Set(providers)];
    for (const providerId of ids) sources[providerId] = { providerId, state: "loading", fromCache: false };
    const snapshot = (): SearchSnapshot => structuredClone({ sequence, state: aggregateState(Object.values(sources)), sources });
    const publish = () => { if (this.sequence === sequence && !controller.signal.aborted) onUpdate?.(snapshot()); };
    publish();
    const done = Promise.all(ids.map(async id => {
      sources[id] = await this.client.searchSource(id, request, controller.signal);
      publish();
    })).then(snapshot);
    return { sequence, done, cancel: () => { if (this.sequence === sequence) this.cancel(); } };
  }
}

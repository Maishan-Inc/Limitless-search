import { MangaDiagnostics } from "./capabilities";
import { MangaSearchClient, MangaRequestSemaphore } from "./client";
import { MangaRequestError, normalizeError, errorState } from "./errors";
import { createMangaNodeTransport } from "./node-transport";
import { createMangaSourceAdapters } from "./providers";
import { createUnifiedMangaSearchAdapters } from "./search-all-transport";
import { SearchCache } from "./cache";
import { guardMangaSourceAdapter } from "./source-access";
import { MangaSourceSettingsStore } from "./source-settings-store";
import { MANGA_SOURCE_CONFIG_EVENT_KEY } from "./source-settings";
import { subscribeMangaLocalChanges } from "./local-events";
import { readBoundedJson } from "./node-protocol";
import type { Operation, ProviderId } from "./types";
import { mangaOperationTimeout } from "./request-limits";

function createRuntime() {
  const diagnostics = new MangaDiagnostics(window.location.origin, Date.now, 300_000, "freeanime_manga_v2");
  const settings = new MangaSourceSettingsStore(async signal => {
    const response = await fetch("/api/manga/config", { signal, mode: "same-origin", credentials: "omit", cache: "no-store", redirect: "error" });
    if (response.status !== 200 && response.status !== 503) throw new Error("Configuration unavailable");
    return readBoundedJson(response, 8192, signal);
  }, () => window.localStorage, store => {
    const global = subscribeMangaLocalChanges(window, [MANGA_SOURCE_CONFIG_EVENT_KEY], () => { void store.invalidate(); });
    const refresh = () => { if (document.visibilityState === "visible") void store.refresh(); };
    window.addEventListener("focus", refresh); window.addEventListener("pageshow", refresh); document.addEventListener("visibilitychange", refresh);
    const timer = setInterval(() => { if (document.visibilityState === "visible") void store.refresh(); }, 30_000);
    return () => { global(); clearInterval(timer); window.removeEventListener("focus", refresh); window.removeEventListener("pageshow", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, false);
  const adapters = createMangaSourceAdapters({ nodeTransport: createMangaNodeTransport() }).map(a => guardMangaSourceAdapter(a, settings));
  const searchAdapters = createUnifiedMangaSearchAdapters();
  // Each submitted search reaches the server log, including repeated queries.
  const client = new MangaSearchClient({ adapters: searchAdapters, diagnostics, sourceAccess: settings, concurrency: 3, timeoutMs: 180_000, cache: new SearchCache(0) });
  return { diagnostics, adapters, searchAdapters, client, settings, librarySlots: new MangaRequestSemaphore(2) };
}
let runtime: ReturnType<typeof createRuntime> | undefined;
export function mangaBrowserRuntime() {
  if (typeof window === "undefined") throw new Error("Browser runtime required");
  return runtime ??= createRuntime();
}

/** Detail/catalog also have a deadline and attempt-scoped diagnostics. */
export async function mangaOperation<T>(id: ProviderId, operation: Operation, signal: AbortSignal, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const { settings } = mangaBrowserRuntime();
  return settings.run(id, operation, signal, inner => allowedOperation(id, operation, inner, work));
}
async function allowedOperation<T>(id: ProviderId, operation: Operation, signal: AbortSignal, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const { diagnostics } = mangaBrowserRuntime();
  const attempt = diagnostics.begin(id, operation);
  const controller = new AbortController();
  const cancel = () => controller.abort(new MangaRequestError(id, operation, "CANCELLED"));
  signal.addEventListener("abort", cancel, { once: true });
  if (signal.aborted) cancel();
  const timer = setTimeout(() => controller.abort(new MangaRequestError(id, operation, "TIMEOUT")), mangaOperationTimeout(operation));
  try {
    const result = await work(controller.signal);
    controller.signal.throwIfAborted();
    diagnostics.record(id, operation, "success", undefined, attempt);
    return result;
  } catch (error) {
    const safe = normalizeError(controller.signal.aborted ? controller.signal.reason : error, id, operation);
    diagnostics.record(id, operation, errorState(safe), safe, attempt);
    throw new MangaRequestError(id, operation, safe.code, { httpStatus: safe.httpStatus, retryAfterMs: safe.retryAfterMs });
  } finally { clearTimeout(timer); signal.removeEventListener("abort", cancel); }
}

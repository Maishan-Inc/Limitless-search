import { MangaRequestError } from "./errors";
import { CloudflareChallengeError } from "../site-api";
import { notifyMangaLocalChange } from "./local-events";
import type { LocalWriteResult } from "./library-storage";
import type { LocalStorageLike } from "./reader-storage";
import type { Operation, ProviderId } from "./types";
import { sourceSupportsOperation } from "./sources";
import { blockedMangaSourceConfig, defaultSourcePreferences, effectiveMangaSources, MANGA_SOURCE_PREFERENCES_KEY, parsePublicMangaSourceConfig, parseSourcePreferences, type MangaSourcePreferences, type PublicMangaSourceConfig, type SourcePreferenceView } from "./source-settings";

function abortable<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) { abort(); return; }
    signal.addEventListener("abort", abort, { once: true });
    Promise.resolve().then(() => { signal.throwIfAborted(); return work(); }).then(value => { signal.throwIfAborted(); resolve(value); }, reject).catch(reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
export interface MangaSourceAccess {
  run<T>(id: ProviderId, operation: Operation, signal: AbortSignal, work: (signal: AbortSignal) => Promise<T>): Promise<T>;
}
export interface MangaSourceSettingsSnapshot {
  loaded: boolean;
  refreshing: boolean;
  challengeStatus?: number;
  global: PublicMangaSourceConfig;
  local: SourcePreferenceView;
  sources: ReturnType<typeof effectiveMangaSources>;
}
/** Owns configuration only. Existing clients, queues, diagnostics and models remain owners of their data. */
export class MangaSourceSettingsStore implements MangaSourceAccess {
  private view: MangaSourceSettingsSnapshot;
  private listeners = new Set<() => void>();
  private active = new Map<AbortController, { id: ProviderId; operation: Operation }>();
  private request?: { controller: AbortController; done: Promise<void> };
  private users = 0;
  private stopWatching?: () => void;
  private watching = false;
  private readonly releasedRequest = new DOMException("Configuration subscription released", "AbortError");
  constructor(private readonly load: (signal: AbortSignal) => Promise<unknown>, private readonly storage: () => LocalStorageLike, private readonly watch?: (store: MangaSourceSettingsStore) => () => void, private readonly useLocalPreferences = true) {
    const global = blockedMangaSourceConfig("unavailable");
    const local = this.readLocal();
    this.view = { loaded: false, refreshing: false, global, local, sources: effectiveMangaSources(global, this.useLocalPreferences ? local.value : defaultSourcePreferences()) };
  }
  private readLocal(): SourcePreferenceView {
    try { return parseSourcePreferences(this.storage().getItem(MANGA_SOURCE_PREFERENCES_KEY)); }
    catch { return { value: defaultSourcePreferences(), status: "unavailable" }; }
  }
  snapshot = () => this.view;
  subscribe = (changed: () => void) => { this.listeners.add(changed); return () => { this.listeners.delete(changed); }; };
  retain(): () => void {
    if (++this.users === 1 && !this.watching) { this.watching = true; this.stopWatching = this.watch?.(this); this.reloadLocal(); void this.refresh(); }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (--this.users !== 0) return;
      // React replaces page subscriptions within one commit. Keep that handoff from
      // aborting a shared read or reporting an intentional release as a network failure.
      queueMicrotask(() => {
        if (this.users || !this.watching) return;
        this.watching = false; this.stopWatching?.(); this.stopWatching = undefined;
        this.request?.controller.abort(this.releasedRequest);
      });
    };
  }
  private apply(patch: Partial<Omit<MangaSourceSettingsSnapshot, "sources">>) {
    const next = { ...this.view, ...patch };
    // Keep the source list stable during polling. A refresh flag alone must not restart route discovery.
    if (next.local !== this.view.local || next.global !== this.view.global) {
      const sources = effectiveMangaSources(next.global, this.useLocalPreferences ? next.local.value : defaultSourcePreferences());
      if (JSON.stringify(sources) !== JSON.stringify(this.view.sources)) next.sources = sources;
    }
    this.view = next;
    // Cancellation happens before UI subscribers run, including queued and cached work.
    for (const [controller, scope] of this.active) {
      const error = this.denied(scope.id, scope.operation);
      if (error) controller.abort(error);
    }
    for (const changed of [...this.listeners]) changed();
  }
  reloadLocal = () => {
    const local = this.readLocal();
    if (JSON.stringify(local) !== JSON.stringify(this.view.local)) this.apply({ local });
  };
  refresh = (): Promise<void> => {
    if (this.request) return this.request.controller.signal.reason === this.releasedRequest ? this.request.done.then(() => this.refresh()) : this.request.done;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    this.apply({ refreshing: true });
    const done = (async () => {
      try {
        const value = await abortable(controller.signal, () => this.load(controller.signal));
        const global = parsePublicMangaSourceConfig(value) ?? blockedMangaSourceConfig("invalid");
        this.apply({ global, loaded: true, refreshing: false, challengeStatus: undefined });
      } catch (error) {
        if (controller.signal.reason === this.releasedRequest) { this.apply({ refreshing: false }); return; }
        // An unavailable policy cannot silently resurrect defaults or old permission.
        this.apply({ global: blockedMangaSourceConfig("unavailable"), loaded: true, refreshing: false,
          challengeStatus: error instanceof CloudflareChallengeError ? error.status : undefined });
      } finally { clearTimeout(timer); this.request = undefined; }
    })();
    this.request = { controller, done };
    return done;
  };
  /** A configuration-change event arriving during a read must be checked again afterwards. */
  invalidate = (): Promise<void> => this.request ? this.request.done.then(() => this.refresh()) : this.refresh();
  updateLocal(change: (current: MangaSourcePreferences) => MangaSourcePreferences): LocalWriteResult {
    const before = this.readLocal();
    if (before.status !== "ready") return { ok: false, reason: before.status === "old_version" ? "old_version" : before.status === "unavailable" ? "unavailable" : "invalid" };
    const next = change(structuredClone(before.value));
    const raw = JSON.stringify(next), parsed = parseSourcePreferences(raw);
    if (parsed.status !== "ready") return { ok: false, reason: "invalid" };
    try {
      this.storage().setItem(MANGA_SOURCE_PREFERENCES_KEY, raw);
      this.apply({ local: parsed }); notifyMangaLocalChange(MANGA_SOURCE_PREFERENCES_KEY);
      return { ok: true };
    } catch (error) { return { ok: false, reason: error instanceof Error && error.name === "QuotaExceededError" ? "quota" : "unavailable" }; }
  }
  resetLocal(): LocalWriteResult {
    try {
      this.storage().setItem(MANGA_SOURCE_PREFERENCES_KEY, JSON.stringify(defaultSourcePreferences()));
      this.apply({ local: { value: defaultSourcePreferences(), status: "ready" } }); notifyMangaLocalChange(MANGA_SOURCE_PREFERENCES_KEY);
      return { ok: true };
    } catch (error) { return { ok: false, reason: error instanceof Error && error.name === "QuotaExceededError" ? "quota" : "unavailable" }; }
  }
  denied(id: ProviderId, operation: Operation): MangaRequestError | undefined {
    if (this.view.challengeStatus) return new MangaRequestError(id, operation, "CLOUDFLARE_CHALLENGE", { httpStatus: this.view.challengeStatus });
    if (!this.view.loaded || ["invalid", "unavailable"].includes(this.view.global.policyState)) return new MangaRequestError(id, operation, "SOURCE_CONFIG_UNAVAILABLE");
    if (!this.view.sources.find(s => s.id === id)?.enabled) return new MangaRequestError(id, operation, "SOURCE_DISABLED");
    if (!sourceSupportsOperation(id, operation)) return new MangaRequestError(id, operation, "UNAVAILABLE");
  }
  async run<T>(id: ProviderId, operation: Operation, signal: AbortSignal, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (!this.view.loaded) await abortable(signal, this.refresh);
    signal.throwIfAborted();
    const denied = this.denied(id, operation); if (denied) throw denied;
    const controller = new AbortController(), cancel = () => controller.abort(signal.reason);
    signal.addEventListener("abort", cancel, { once: true }); if (signal.aborted) cancel();
    this.active.set(controller, { id, operation });
    try { return await abortable(controller.signal, () => work(controller.signal)); }
    finally { signal.removeEventListener("abort", cancel); this.active.delete(controller); }
  }
  stats() { return { active: this.active.size, listeners: this.listeners.size, users: this.users, configRequest: !!this.request }; }
}

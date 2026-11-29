import { errorState, mangaError } from "./errors";
import { sourceSupportsOperation } from "./sources";
import { PROVIDER_IDS, type CapabilityEvidence, type DataAccessPath, type MangaError, type Operation, type ProviderId, type RequestState, type SourceDiagnostic } from "./types";

export const OPERATIONS: readonly Operation[] = ["search", "detail", "catalog", "chapterImages", "imageDisplay", "imageBytes", "zip"];

/** Evidence is scoped to an actual page origin and expires; terminal success grants nothing. */
export class MangaDiagnostics {
  private readonly evidence = new Map<string, CapabilityEvidence>();
  private readonly diagnostics = new Map<string, SourceDiagnostic>();
  private readonly attempts = new Map<string, number>();
  private readonly listeners = new Set<() => void>();
  private revision = 0;
  subscribe = (changed: () => void) => { this.listeners.add(changed); return () => { this.listeners.delete(changed); }; };
  version = () => this.revision;
  private changed() { this.revision++; for (const changed of [...this.listeners]) changed(); }
  constructor(private readonly origin: string, private readonly now: () => number = Date.now, private readonly healthTtlMs = 300_000, readonly accessPath: DataAccessPath = 'source_direct') {}
  private key(id: ProviderId, operation: Operation): string { return `${id}:${operation}`; }
  recordEvidence(id: ProviderId, operation: Operation, evidence: CapabilityEvidence): void {
    this.evidence.set(this.key(id, operation), structuredClone(evidence));
    this.changed();
  }
  capability(id: ProviderId, operation: Operation): CapabilityEvidence["status"] {
    if (!sourceSupportsOperation(id, operation)) return "unavailable";
    const proof = this.evidence.get(this.key(id, operation));
    if (proof && (proof.accessPath ?? 'source_direct') !== this.accessPath) return "unverified";
    const validContext = this.accessPath !== 'source_direct' ? proof?.context === 'same_origin_browser' : proof?.context === 'cross_origin_browser';
    if (!proof || !validContext || proof.origin !== this.origin || !Number.isFinite(Date.parse(proof.observedAt)) || !Number.isFinite(Date.parse(proof.validUntil)) || Date.parse(proof.validUntil) <= this.now() || Date.parse(proof.observedAt) > this.now() || Date.parse(proof.validUntil) <= Date.parse(proof.observedAt)) return "unverified";
    // A failed newer observation must not resurrect older proof when UI health expires.
    const latest = this.diagnostics.get(this.key(id, operation));
    if (latest?.error && latest.state !== "cancelled" && latest.lastResultAt && Date.parse(latest.lastResultAt) >= Date.parse(proof.observedAt)) return "unavailable";
    if (operation === "zip" && proof.status === "available") {
      if (!proof.completeChapter || this.capability(id, "chapterImages") !== "available" || this.capability(id, "imageBytes") !== "available") return "unverified";
    }
    return proof.status;
  }
  begin(id: ProviderId, operation: Operation): number {
    const key = this.key(id, operation);
    const attempt = (this.attempts.get(key) ?? 0) + 1;
    this.attempts.set(key, attempt);
    const previous = this.get(id, operation);
    this.diagnostics.set(this.key(id, operation), { ...previous, state: "loading", lastAttemptAt: new Date(this.now()).toISOString(), error: undefined, retry: { allowed: false } });
    this.changed();
    return attempt;
  }
  record(id: ProviderId, operation: Operation, state: RequestState, error?: MangaError, attempt?: number): void {
    if (attempt !== undefined && attempt !== this.attempts.get(this.key(id, operation))) return;
    const previous = this.get(id, operation);
    const safe = error ? mangaError(id, operation, error.code, { httpStatus: error.httpStatus, retryAfterMs: error.retryAfterMs }) : undefined;
    const now = this.now();
    this.diagnostics.set(this.key(id, operation), {
      providerId: id, operation, state: state === "partial" ? state : safe ? errorState(safe) : state,
      lastAttemptAt: previous.lastAttemptAt ?? new Date(now).toISOString(),
      lastResultAt: new Date(now).toISOString(), error: safe,
      retry: { allowed: safe?.retryable ?? false, ...(safe?.retryAfterMs ? { after: new Date(now + safe.retryAfterMs).toISOString() } : {}) },
    });
    this.changed();
  }
  get(id: ProviderId, operation: Operation): SourceDiagnostic {
    const entry = this.diagnostics.get(this.key(id, operation));
    if (!entry) return { providerId: id, operation, state: "unverified", retry: { allowed: false } };
    const copy = structuredClone(entry);
    if (copy.state !== "loading" && copy.lastResultAt && this.now() - Date.parse(copy.lastResultAt) >= this.healthTtlMs) {
      copy.state = "unverified";
      copy.error = undefined;
      copy.retry = { allowed: false };
    }
    return copy;
  }
  snapshot() {
    return PROVIDER_IDS.map(providerId => ({ providerId, operations: OPERATIONS.map(operation => ({ ...this.get(providerId, operation), capability: this.capability(providerId, operation) })) }));
  }
}

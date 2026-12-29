import { MangaRequestError, normalizeError } from "./errors";
import { imageFormat } from "./media";
import { READER_LIMITS, type ReaderColumns } from "./reader-core";
import type { MangaError, MangaImage } from "./types";
import { MANGA_IMAGE_REQUEST_TIMEOUT_MS } from "./request-limits";

export interface DecodedPage { url: string; width: number; height: number; bytes: number; }
export interface PageResource { state: "loading" | "ready" | "failed"; page?: DecodedPage; error?: MangaError; attempts: number; }
type Bytes = { bytes: Uint8Array; contentType: string; format: NonNullable<MangaImage["format"]> };
export interface PageLoader { bytes(image: MangaImage, signal: AbortSignal): Promise<Bytes>; create(bytes: Uint8Array, type: string): string; revoke(url: string): void; decode(url: string, signal: AbortSignal): Promise<{ width: number; height: number }>; }

export function browserPageLoader(bytes: PageLoader["bytes"]): PageLoader {
  return { bytes, create: (data, type) => URL.createObjectURL(new Blob([new Uint8Array(data)], { type })), revoke: url => URL.revokeObjectURL(url),
    decode: (url, signal) => new Promise((resolve, reject) => {
      const img = new Image();
      const clean = () => { img.onload = null; img.onerror = null; signal.removeEventListener("abort", abort); img.src = ""; };
      const abort = () => { clean(); reject(signal.reason); };
      img.onerror = () => { clean(); reject(new Error("Image decode failed")); };
      img.onload = async () => {
        try { await img.decode(); signal.throwIfAborted(); const width = img.naturalWidth, height = img.naturalHeight; if (!width || !height) throw new Error("Invalid dimensions"); clean(); resolve({ width, height }); } catch (error) { clean(); reject(error); }
      };
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort(); else img.src = url;
    }) };
}
/** One pool per chapter. The window is also the queue: no unbounded speculative jobs. */
export class ReaderResources {
  private desired: number[] = [];
  private lastPage = 0;
  private direction = 1;
  private entries = new Map<number, PageResource>();
  private jobs = new Map<number, AbortController>();
  private attempts = new Map<number, number>();
  private suppressed = new Set<number>();
  private failures = new Map<number, PageResource>();
  private verification?: PageResource;
  private disposed = false;
  private bytes = 0;
  private concurrency = 1;
  private retryTimers = new Set<ReturnType<typeof setTimeout>>();
  private retryPending = new Set<number>();
  constructor(private readonly images: readonly MangaImage[], private readonly loader: PageLoader, private readonly changed: () => void) {}
  get(page: number) { return this.entries.get(page) ?? (this.verification && this.desired.includes(page) ? this.verification : undefined); }
  get needsVerification() { return !!this.verification; }
  indices() { return [...this.entries.keys()]; }
  stats() { return { entries: this.entries.size, active: this.jobs.size, bytes: this.bytes, urls: [...this.entries.values()].filter(e => e.page).length, disposed: this.disposed, concurrency: this.concurrency }; }
  setWindow(pages: readonly number[], current: number, columns: ReaderColumns = 1) {
    if (this.disposed) return;
    this.suppressed.delete(current);
    if (current !== this.lastPage) this.direction = Math.sign(current - this.lastPage);
    this.lastPage = current;
    const row = Math.floor(current / columns);
    const priority = (page: number) => {
      const distance = Math.floor(page / columns) - row;
      return Math.abs(distance) * 2 + Number(distance * this.direction < 0);
    };
    this.desired = [...new Set(pages)].filter(p => Number.isSafeInteger(p) && !!this.images[p])
      .sort((a, b) => priority(a) - priority(b) || Math.abs(a - current) - Math.abs(b - current))
      .slice(0, columns === 3 ? 9 : READER_LIMITS.cache);
    for (const [index, job] of this.jobs) if (!this.desired.includes(index)) job.abort();
    for (const index of this.entries.keys()) if (!this.desired.includes(index)) this.remove(index);
    this.pump();
  }
  retry(index: number) {
    const error = this.entries.get(index)?.error;
    if (this.disposed || this.verification || !error?.retryable || (this.attempts.get(index) ?? 0) >= 1 + READER_LIMITS.retries || this.jobs.has(index) || this.retryPending.has(index)) return;
    this.retryPending.add(index);
    const timer = setTimeout(() => { this.retryTimers.delete(timer); this.retryPending.delete(index); if (this.disposed || !this.desired.includes(index) || (this.attempts.get(index) ?? 0) >= 1 + READER_LIMITS.retries) return; this.failures.delete(index); this.remove(index); this.pump(); }, Math.min(60_000, Math.max(0, error.retryAfterMs ?? 0)));
    this.retryTimers.add(timer);
  }
  private remove(index: number) {
    const entry = this.entries.get(index); if (entry?.page) { this.loader.revoke(entry.page.url); this.bytes -= entry.page.bytes; } this.entries.delete(index);
  }
  private pump() {
    if (this.disposed || this.verification) return;
    for (const index of this.desired) {
      if (this.jobs.size >= this.concurrency) break;
      if (!this.entries.has(index) && this.failures.has(index)) { this.entries.set(index, this.failures.get(index)!); this.changed(); }
      if (!this.suppressed.has(index) && !this.jobs.has(index) && !this.entries.has(index)) void this.load(index);
    }
  }
  private async load(index: number) {
    const image = this.images[index], job = new AbortController(), attempts = (this.attempts.get(index) ?? 0) + 1;
    this.attempts.set(index, attempts); this.jobs.set(index, job); this.entries.set(index, { state: "loading", attempts }); this.changed();
    let url: string | undefined;
    const deadline = setTimeout(() => job.abort(new MangaRequestError(image.providerId, "imageBytes", "TIMEOUT")), MANGA_IMAGE_REQUEST_TIMEOUT_MS);
    try {
      if (image.address.expiresAt && Date.parse(image.address.expiresAt) <= Date.now()) throw new MangaRequestError(image.providerId, "imageBytes", "EXPIRED_IMAGE");
      const transferStart = Date.now();
      const result = await this.loader.bytes(image, job.signal); job.signal.throwIfAborted();
      // Begin with the current page alone. A slow measured path keeps prefetch
      // serial; a faster path can use the existing three-request bound.
      const transferMs = Math.max(1, Date.now() - transferStart);
      this.concurrency = result.bytes.length / transferMs >= 256 * 1024 / 1000 ? READER_LIMITS.concurrency : 1;
      const format = imageFormat(result.bytes), mime = result.contentType.split(";", 1)[0].trim().toLowerCase(), expected = format === "jpeg" ? "image/jpeg" : `image/${format}`;
      if (!format || result.format !== format || (image.format && image.format !== format) || ![expected, "application/octet-stream", ""].includes(mime) || result.bytes.length > READER_LIMITS.bytes) throw new MangaRequestError(image.providerId, "imageBytes", "INVALID_IMAGE");
      url = this.loader.create(result.bytes, expected);
      let dimensions: { width: number; height: number };
      try { dimensions = await this.loader.decode(url, job.signal); } catch (error) { if (job.signal.aborted) throw error; throw new MangaRequestError(image.providerId, "imageDisplay", "INVALID_IMAGE"); }
      job.signal.throwIfAborted();
      if (this.disposed || !this.desired.includes(index)) return;
      // Discard the farthest cached pages before publishing bytes. Evicted prefetch is not requeued here.
      for (const other of [...this.desired].reverse()) {
        if (this.bytes + result.bytes.length <= READER_LIMITS.bytes) break;
        if (other !== index && this.desired.indexOf(other) > this.desired.indexOf(index) && this.entries.get(other)?.page) { this.remove(other); this.suppressed.add(other); }
      }
      if (this.bytes + result.bytes.length > READER_LIMITS.bytes) { this.remove(index); this.suppressed.add(index); return; }
      this.entries.set(index, { state: "ready", attempts, page: { url, ...dimensions, bytes: result.bytes.length } }); this.bytes += result.bytes.length; url = undefined;
    } catch (error) {
      if (!this.disposed && this.desired.includes(index) && (!job.signal.aborted || job.signal.reason instanceof MangaRequestError)) {
        const failure: PageResource = { state: "failed", attempts, error: normalizeError(job.signal.aborted ? job.signal.reason : error, image.providerId, "imageBytes") };
        if (failure.error?.code === "CLOUDFLARE_CHALLENGE") {
          // Retain decoded pages, but stop queued and in-flight prefetch until a document reload.
          this.verification = failure;
          for (const other of this.jobs.values()) if (other !== job) other.abort();
        }
        this.entries.set(index, failure); this.failures.set(index, failure);
      } else { this.remove(index); this.attempts.set(index, attempts - 1); }
    } finally {
      clearTimeout(deadline); if (url) this.loader.revoke(url); this.jobs.delete(index);
      if (!this.disposed) { this.changed(); this.pump(); }
    }
  }
  dispose() { this.disposed = true; this.desired = []; for (const job of this.jobs.values()) job.abort(); for (const timer of this.retryTimers) clearTimeout(timer); this.retryTimers.clear(); this.retryPending.clear(); for (const index of this.entries.keys()) this.remove(index); }
}

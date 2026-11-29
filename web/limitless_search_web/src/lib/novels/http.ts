export class SourceError extends Error {
  constructor(readonly status: number) { super(`Novel source response ${status}`); }
}

export async function readSource(url: string, limit: number, signal: AbortSignal, options: { headers?: HeadersInit; timeout?: number } = {}) {
  signal.throwIfAborted();
  const response = await fetch(url, {
    redirect: "error", cache: "no-store", headers: options.headers,
    signal: AbortSignal.any([signal, AbortSignal.timeout(options.timeout ?? 12_000)]),
  });
  if (!response.ok || !response.body) throw new SourceError([403, 404, 429].includes(response.status) ? response.status : 502);
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) throw new SourceError(502);
      parts.push(value);
    }
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
  return Buffer.concat(parts, length);
}

export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function string(value: unknown) { return typeof value === "string" ? value.trim() : ""; }
export const numericId = /^\d{10,20}$/;

export function validId(id: string) {
  if (!numericId.test(id)) throw new SourceError(400);
  return id;
}

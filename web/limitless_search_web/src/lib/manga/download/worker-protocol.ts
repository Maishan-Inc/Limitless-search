export const ZIP_WORKER_PROTOCOL = "limitless-manga-zip/v1" as const;
export type ZipWorkerRequest = { protocol: typeof ZIP_WORKER_PROTOCOL; session: string; request: number } & (
  { type: "open"; limits: { volumeBytes: number; entries: number } } |
  { type: "add"; path: string; bytes: ArrayBuffer } |
  { type: "finish"; manifest: string } | { type: "cancel" }
);
export type ZipWorkerResponse = { protocol: typeof ZIP_WORKER_PROTOCOL; session: string } & (
  { type: "chunk"; bytes: ArrayBuffer; final: boolean } |
  { type: "ack"; request: number; sha256?: string } |
  { type: "error"; request: number; code: "ZIP_LIMIT" | "WORKER_FAILED" }
);

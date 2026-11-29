import type { Operation } from "./types";

/** Includes browser body transfer, validation and decode. Public image transfer can
 * outlast the much smaller document response without requiring another parse. */
export const MANGA_IMAGE_REQUEST_TIMEOUT_MS = 120_000;
export const MANGA_DOCUMENT_REQUEST_TIMEOUT_MS = 20_000;
export const mangaOperationTimeout = (operation: Operation) => operation === "imageBytes" || operation === "imageDisplay"
  ? MANGA_IMAGE_REQUEST_TIMEOUT_MS : MANGA_DOCUMENT_REQUEST_TIMEOUT_MS;

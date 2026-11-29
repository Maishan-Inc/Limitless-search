import { createSourceAdapter, type SourceAdapterOptions } from "./adapter";
export const createTukuAdapter = (options: SourceAdapterOptions = {}) =>
  createSourceAdapter("tuku", options);

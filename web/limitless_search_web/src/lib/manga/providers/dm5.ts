import { createSourceAdapter, type SourceAdapterOptions } from "./adapter";
export const createDm5Adapter = (options: SourceAdapterOptions = {}) =>
  createSourceAdapter("dm5", options);

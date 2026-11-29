import { createSourceAdapter, type SourceAdapterOptions } from "./adapter";
export const createDumanwuAdapter = (options: SourceAdapterOptions = {}) =>
  createSourceAdapter("dumanwu", options);

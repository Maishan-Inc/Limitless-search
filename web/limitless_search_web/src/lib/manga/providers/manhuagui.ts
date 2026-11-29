import { createSourceAdapter, type SourceAdapterOptions } from "./adapter";
export const createManhuaguiAdapter = (options: SourceAdapterOptions = {}) =>
  createSourceAdapter("manhuagui", options);

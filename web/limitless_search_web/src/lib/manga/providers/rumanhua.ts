import { createSourceAdapter, type SourceAdapterOptions } from "./adapter";
export const createRumanhuaAdapter = (options: SourceAdapterOptions = {}) =>
  createSourceAdapter("rumanhua", options);

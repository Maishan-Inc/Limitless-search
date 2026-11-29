import { createSourceAdapter, type SourceAdapterOptions } from "./adapter";
export const createManbenAdapter = (options: SourceAdapterOptions = {}) =>
  createSourceAdapter("manben", options);

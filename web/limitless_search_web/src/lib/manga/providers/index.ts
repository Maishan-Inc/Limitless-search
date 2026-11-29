import { LEGACY_PROVIDER_IDS } from "../types";
import { createSourceAdapter, type SourceAdapterOptions } from "./adapter";
export * from "./adapter";
export * from "./parsers";
export * from "./data";
export * from "./verification";
export * from "./dongman";
export * from "./tonarinoyj";
export * from "./ganganonline";
export * from "./ganma";
export * from "./mangaplus";
export { createTukuAdapter } from "./tuku";
export { createDm5Adapter } from "./dm5";
export { createDumanwuAdapter } from "./dumanwu";
export { createRumanhuaAdapter } from "./rumanhua";
export { createManbenAdapter } from "./manben";
export { createManhuaguiAdapter } from "./manhuagui";
export const createMangaSourceAdapters = (options: SourceAdapterOptions = {}) =>
  LEGACY_PROVIDER_IDS.map((id) => createSourceAdapter(id, options));

import type { Language } from "../locale";
import { mangaUnifiedCopy } from "../manga-unified-i18n";
import { PROVIDER_IDS, type ProviderId } from "./types";

export function mangaLineName(id: ProviderId, sources: readonly { providerId: ProviderId; publicName?: string }[], language: Language): string {
  return sources.find(source => source.providerId === id)?.publicName?.trim()
    || mangaUnifiedCopy[language].line.replace("{n}", String(PROVIDER_IDS.indexOf(id) + 1));
}

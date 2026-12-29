"use client";
import { useEffect, useSyncExternalStore } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { mangaSourceCopy, mangaSourceName } from "@/lib/manga-source-i18n";
import { mangaBrowserRuntime } from "@/lib/manga/browser-runtime";
import { blockedMangaSourceConfig, defaultSourcePreferences, effectiveMangaSources } from "@/lib/manga/source-settings";
import type { MangaSourceSettingsSnapshot } from "@/lib/manga/source-settings-store";
import type { ProviderId } from "@/lib/manga/types";
import { MangaVerificationNotice } from "./shared";

const global = blockedMangaSourceConfig("unavailable"), local = { value: defaultSourcePreferences(), status: "ready" as const };
const serverSnapshot: MangaSourceSettingsSnapshot = { loaded: false, refreshing: false, global, local, sources: effectiveMangaSources(global, local.value) };
const noopSubscribe = () => () => {};
export function useMangaSourceSettings() {
  const store = typeof window === "undefined" ? undefined : mangaBrowserRuntime().settings;
  const snapshot = useSyncExternalStore(store?.subscribe ?? noopSubscribe, store?.snapshot ?? (() => serverSnapshot), () => serverSnapshot);
  useEffect(() => store?.retain(), [store]);
  return { ...snapshot, store };
}
export function MangaSourceStatus({ id }: { id: ProviderId }) {
  const { language } = useLanguage(), copy = mangaSourceCopy[language];
  const settings = useMangaSourceSettings(), source = settings.sources.find(s => s.id === id)!;
  if (!settings.loaded) return null;
  if (settings.challengeStatus) return <MangaVerificationNotice />;
  const invalid = ["invalid", "unavailable"].includes(settings.global.policyState);
  if (source.enabled) return null;
  return <p role="status" className="manga-error" data-source-policy={invalid ? settings.global.policyState : "disabled"}>{invalid ? settings.global.policyState === "invalid" ? copy.configInvalid : copy.configUnavailable : copy.disabledReason}</p>;
}
export function SourceOrderButtons({ id, index, length, move, disabled = false }: { id: ProviderId; index: number; length: number; move: (from: number, to: number) => void; disabled?: boolean }) {
  const { language } = useLanguage(), copy = mangaSourceCopy[language], name = mangaSourceName(id, language);
  return <div className="manga-source-order-controls"><button type="button" className="manga-button" disabled={disabled || index === 0} onClick={() => move(index, index - 1)} aria-label={`${name} · ${copy.up}`}><ArrowUp size={16} aria-hidden="true" />{copy.up}</button><button type="button" className="manga-button" disabled={disabled || index === length - 1} onClick={() => move(index, index + 1)} aria-label={`${name} · ${copy.down}`}><ArrowDown size={16} aria-hidden="true" />{copy.down}</button></div>;
}

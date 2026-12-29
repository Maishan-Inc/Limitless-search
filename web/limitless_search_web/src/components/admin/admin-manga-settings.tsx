"use client";
import { CloudflareChallengeError, fetchSiteApi, siteChallengeText } from "@/lib/site-api";
import { useState, useSyncExternalStore } from "react";
import { useLanguage } from "@/lib/i18n";
import { mangaSourceCopy, mangaSourceName } from "@/lib/manga-source-i18n";
import { mangaContentLanguageName, mangaLanguageCopy } from "@/lib/manga-language-i18n";
import { defaultMangaSources, MANGA_SOURCE_CONFIG_EVENT_KEY, MANGA_SOURCE_SETTING_KEY, parseMangaSourceSettings } from "@/lib/manga/source-settings";
import { MANGA_SOURCES } from "@/lib/manga/sources";
import { notifyMangaLocalChange } from "@/lib/manga/local-events";
import { mangaDate } from "@/lib/manga/format";
import { SourceOrderButtons } from "../manga/source-settings";
import { mangaUnifiedCopy } from "@/lib/manga-unified-i18n";
import { mangaLineName } from "@/lib/manga/line-name";

const subscribeHydration = () => () => undefined;

export function AdminMangaSettings({ value, updatedAt }: { value: unknown; updatedAt?: string }) {
  const { language } = useLanguage(), copy = mangaSourceCopy[language], unified = mangaUnifiedCopy[language];
  // Server and initial client text must match before formatting in the browser's time zone.
  const localTimeReady = useSyncExternalStore(subscribeHydration, () => true, () => false);
  const [config, setConfig] = useState(() => parseMangaSourceSettings(value) ?? defaultMangaSources());
  const [saved, setSaved] = useState(() => parseMangaSourceSettings(value));
  const [at, setAt] = useState(updatedAt), [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<"saved" | "invalidConfig" | "unauthorized" | "originRejected" | "network" | "challenge">();
  const move = (from: number, to: number) => setConfig(before => { const sources = [...before.sources]; const [entry] = sources.splice(from, 1); sources.splice(to, 0, entry); return { version: 1, sources }; });
  const save = async () => {
    if (busy) return; setBusy(true); setMessage(undefined);
    try {
      const response = await fetchSiteApi("/api/admin/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ values: { [MANGA_SOURCE_SETTING_KEY]: config } }) });
      if (!response.ok) { setMessage(response.status === 401 ? "unauthorized" : response.status === 403 ? "originRejected" : response.status === 400 ? "invalidConfig" : "network"); return; }
      setSaved(structuredClone(config)); setAt(new Date().toISOString()); setMessage("saved");
      try { localStorage.setItem(MANGA_SOURCE_CONFIG_EVENT_KEY, String(Date.now())); } catch { /* Same-tab event works without persistence. */ }
      notifyMangaLocalChange(MANGA_SOURCE_CONFIG_EVENT_KEY);
    } catch (error) { setMessage(error instanceof CloudflareChallengeError ? "challenge" : "network"); } finally { setBusy(false); }
  };
  return <section className="manga-source-settings manga-admin-source-settings" aria-labelledby="admin-manga-sources-heading" data-admin-manga-settings>
    <h2 id="admin-manga-sources-heading">{copy.globalTitle}</h2><p>{copy.globalScope}</p><p>{unified.namingHint}</p>{!saved && <p className="manga-error" role="status">{copy.configInvalid}</p>}
    <ol className="manga-source-settings-list">{config.sources.map((source, index) => {
      const metadata = MANGA_SOURCES.find(s => s.id === source.providerId)!;
      return <li key={source.providerId} data-global-source={source.providerId}>
        <h3>{mangaSourceName(source.providerId, language)}</h3><p className="manga-muted">{new URL(metadata.origin).hostname}</p>
        <label>{unified.publicName}<input type="text" maxLength={40} value={source.publicName ?? ""} placeholder={mangaLineName(source.providerId, [], language)} disabled={busy} onChange={event => { const publicName = event.target.value; setMessage(undefined); setConfig(before => ({ ...before, sources: before.sources.map(entry => entry.providerId === source.providerId ? { ...entry, publicName } : entry) })); }} /></label>
        <p className="manga-muted">{mangaLanguageCopy[language].contentLanguage} · {metadata.contentLanguages.map(code => mangaContentLanguageName(code, language)).join(" / ")}</p>
        {metadata.operations.length === 1 && <p className="manga-muted">{mangaLanguageCopy[language].searchOnly}</p>}
        <label className="manga-global-source-switch"><input type="checkbox" checked={source.enabled} disabled={busy} onChange={event => { const enabled = event.target.checked; setMessage(undefined); setConfig(before => ({ ...before, sources: before.sources.map(s => s.providerId === source.providerId ? { ...s, enabled } : s) })); }} /><span>{source.enabled ? copy.enabled : copy.disabled}</span></label>
        <SourceOrderButtons id={source.providerId} index={index} length={config.sources.length} move={move} disabled={busy} />
      </li>;
    })}</ol>
    <div className="manga-source-settings-actions"><button type="button" className="manga-button manga-primary" disabled={busy || JSON.stringify(config) === JSON.stringify(saved)} onClick={() => void save()}>{busy ? copy.saving : copy.save}</button>{at && <time dateTime={at}>{localTimeReady ? mangaDate(at, language) ?? copy.dateUnknown : at.slice(0, 10)}</time>}</div><p role="status" data-admin-source-feedback={message}>{message === "challenge" ? siteChallengeText[language] : message ? copy[message] : ""}</p>
  </section>;
}

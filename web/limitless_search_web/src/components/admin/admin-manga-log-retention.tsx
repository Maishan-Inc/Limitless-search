"use client";
import { CloudflareChallengeError, fetchSiteApi, siteChallengeText } from "@/lib/site-api";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { mangaUnifiedCopy } from "@/lib/manga-unified-i18n";
import { MANGA_LOG_RETENTION_KEY, validMangaLogRetention } from "@/lib/manga/search-log-settings";

export function AdminMangaLogRetention({ days, saved }: { days: number; saved?: () => void }) {
  const { language } = useLanguage(), copy = mangaUnifiedCopy[language];
  const [value, setValue] = useState(String(days)), [busy, setBusy] = useState(false), [message, setMessage] = useState<"saved" | "loadFailed" | "challenge">();
  const save = async () => {
    if (busy || !validMangaLogRetention(Number(value))) return;
    setBusy(true); setMessage(undefined);
    try {
      const response = await fetchSiteApi("/api/admin/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ values: { [MANGA_LOG_RETENTION_KEY]: Number(value) } }) });
      if (!response.ok) throw new Error();
      setMessage("saved"); saved?.();
    } catch (error) { setMessage(error instanceof CloudflareChallengeError ? "challenge" : "loadFailed"); } finally { setBusy(false); }
  };
  return <section className="manga-log-retention">
    <label htmlFor="manga-log-retention">{copy.retention}</label><div><input id="manga-log-retention" type="number" min={1} max={365} step={1} value={value} onChange={event => { setValue(event.target.value); setMessage(undefined); }} disabled={busy} /><button className="manga-button manga-primary" type="button" disabled={busy || !validMangaLogRetention(Number(value))} onClick={() => void save()}>{copy.save}</button></div>
    <p className="manga-muted">{copy.retentionHint}</p>{message && <p role="status">{message === "challenge" ? siteChallengeText[language] : copy[message]}</p>}
  </section>;
}

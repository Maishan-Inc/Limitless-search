"use client";
import { CloudflareChallengeError, fetchSiteApi } from "@/lib/site-api";
import { Select } from "@/components/ui/select";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Bot, CheckCircle2, Clock3, FileText, Info, KeyRound, Loader2, Save, Search, ShieldCheck } from "lucide-react";
import { adminAuthCopy, classifyAdminError, getAdminPathError, type AdminErrorKey } from "@/lib/admin-auth-i18n";
import { adminSettingsCopy, getSettingCopy, type SettingName } from "@/lib/admin-settings-i18n";
import { useLanguage } from "@/lib/i18n";
import { settingDefinitions, type SettingValue } from "@/lib/settings-definitions";
import { AdminMangaSettings } from "./admin-manga-settings";
import { AdminMangaLogRetention } from "./admin-manga-log-retention";
import Link from "next/link";
import { mangaUnifiedCopy } from "@/lib/manga-unified-i18n";
import { novelRequestLogCopy } from "@/lib/novel-request-log-i18n";
import { DEFAULT_MANGA_LOG_RETENTION_DAYS, validMangaLogRetention } from "@/lib/manga/search-log-settings";
import { validFullTextUrl } from "@/lib/novels/settings";

type SettingRow = { key: string; category: string; value: SettingValue; isSecret: boolean; updatedAt: string };
type AdminSettingsPanelProps = { settings: SettingRow[]; adminBasePath: string };
type GroupKey = "ai" | "captcha" | "rankings" | "prompts" | "core" | "novel";

const groups: Array<{ key: GroupKey; icon: typeof Bot; fields: SettingName[] }> = [
  { key: "novel", icon: BookOpen, fields: ["novelEnabled", "novelFulltextEnabled", "novelFulltextApiUrl", "novelFulltextApiToken"] },
  { key: "ai", icon: Bot, fields: ["aiSuggestEnabled", "aiSuggestBaseUrl", "aiSuggestModel", "aiSuggestApiKey", "aiSuggestThreshold", "aiSuggestRequireCaptcha", "rankingsBaseUrl", "rankingsModel", "rankingsApiKey"] },
  { key: "captcha", icon: ShieldCheck, fields: ["captchaProvider", "turnstileSiteKey", "turnstileSecretKey", "hcaptchaSiteKey", "hcaptchaSecretKey"] },
  { key: "rankings", icon: Clock3, fields: ["rankingsEnabled", "rankingsNavEnabled", "rankingsRunAt", "rankingsTimezone", "rankingsRunOnStartup", "rankingsMinItems", "rankingsSyncToken", "rankingsDataDir"] },
  { key: "prompts", icon: FileText, fields: ["aiSuggestPrompt", "promptYearly", "promptMonthly", "promptDaily", "promptModeration", "promptTranslate", "promptScore", "promptVerify"] },
  { key: "core", icon: Search, fields: ["adminPath", "coreChannels", "coreEnabledPlugins", "coreProxy", "coreCacheEnabled", "coreCacheMaxSize", "coreCacheTtl", "coreAsyncEnabled", "coreAsyncResponseTimeout", "coreAsyncMaxWorkers", "coreAsyncMaxTasks", "coreAsyncCacheTtlHours"] },
];

const normalizeForInput = (value: SettingValue) => {
  if (Array.isArray(value)) return value.join("\n");
  if (typeof value === "object" && value !== null) return JSON.stringify(value, null, 2);
  return String(value ?? "");
};
const parseInputValue = (raw: string, current: SettingValue): SettingValue => {
  if (Array.isArray(current)) return raw.split(/[,\n]/).map((item) => item.trim()).filter(Boolean);
  if (typeof current === "boolean") return raw === "true";
  if (typeof current === "number") return Number(raw);
  return raw;
};

export function AdminSettingsPanel({ settings, adminBasePath }: AdminSettingsPanelProps) {
  const router = useRouter();
  const { language } = useLanguage();
  const copy = adminSettingsCopy[language];
  const [isPending, startTransition] = useTransition();
  const settingMap = useMemo(() => new Map(settings.map((setting) => [setting.key, setting])), [settings]);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(settings.map((setting) => [setting.key, normalizeForInput(setting.value)])));
  const [savedValues, setSavedValues] = useState(values);
  const [activeGroup, setActiveGroup] = useState<GroupKey>("ai");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(false);
  const [error, setError] = useState<AdminErrorKey | null>(null);
  const [invalidNumber, setInvalidNumber] = useState<SettingName | null>(null);
  const [invalidNovelUrl, setInvalidNovelUrl] = useState(false);
  const active = groups.find((group) => group.key === activeGroup)!;
  const dirty = active.fields.some((name) => values[settingDefinitions[name].key] !== savedValues[settingDefinitions[name].key]);
  const updateValue = (key: string, value: string) => { setValues((previous) => ({ ...previous, [key]: value })); setFeedback(false); setError(null); setInvalidNumber(null); setInvalidNovelUrl(false); };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(false); setError(null); setInvalidNumber(null); setInvalidNovelUrl(false);
    for (const name of active.fields) {
      const key = settingDefinitions[name].key;
      const setting = settingMap.get(key);
      const raw = values[key] ?? "";
      if (typeof setting?.value === "number") {
        const minimum = name === "aiSuggestThreshold" ? 0 : 1;
        const number = Number(raw);
        if (!raw.trim() || !Number.isFinite(number) || !Number.isInteger(number) || number < minimum) {
          setInvalidNumber(name);
          document.getElementById(`setting-${name}`)?.focus();
          return;
        }
      }
      if (name === "novelFulltextApiUrl" && !validFullTextUrl(raw)) {
        setInvalidNovelUrl(true);
        document.getElementById(`setting-${name}`)?.focus();
        return;
      }
      if (name === "adminPath") {
        const pathError = getAdminPathError(raw);
        if (pathError) { setError(pathError); document.getElementById(`setting-${name}`)?.focus(); return; }
      }
    }
    setSaving(true);
    const payload: Record<string, SettingValue> = {};
    for (const name of active.fields) {
      const field = settingDefinitions[name].key;
      const setting = settingMap.get(field);
      if (setting) payload[field] = parseInputValue(values[field] ?? "", setting.value);
    }
    try {
      const response = await fetchSiteApi("/api/admin/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ values: payload }) });
      const json = (await response.json().catch(() => ({}))) as { message?: string; adminPath?: string };
      if (!response.ok) { setError(classifyAdminError(json.message, response.status)); return; }
      setFeedback(true);
      const cleared = { ...values };
      for (const name of active.fields) {
        const key = settingDefinitions[name].key;
        if (settingMap.get(key)?.isSecret) cleared[key] = "";
      }
      setValues(cleared);
      setSavedValues((previous) => ({ ...previous, ...Object.fromEntries(active.fields.map((name) => { const key = settingDefinitions[name].key; return [key, cleared[key]]; })) }));
      startTransition(() => router.refresh());
      if (json.adminPath && json.adminPath !== adminBasePath) window.location.href = `${json.adminPath}/settings`;
    } catch (error) { setError(error instanceof CloudflareChallengeError ? "challenge" : "network"); }
    finally { setSaving(false); }
  };

  const inputClass = "w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-500/10 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:focus:border-emerald-500";

  return (
    <div className="space-y-5">
      <AdminMangaSettings value={settingMap.get(settingDefinitions.mangaSources.key)?.value ?? settingDefinitions.mangaSources.defaultValue} updatedAt={settingMap.get(settingDefinitions.mangaSources.key)?.updatedAt} />
      <div className="manga-source-settings manga-admin-logs"><AdminMangaLogRetention days={validMangaLogRetention(settingMap.get(settingDefinitions.mangaLogRetention.key)?.value) ? settingMap.get(settingDefinitions.mangaLogRetention.key)!.value as number : DEFAULT_MANGA_LOG_RETENTION_DAYS} /><Link className="manga-button" href={`${adminBasePath}/manga-logs`}>{mangaUnifiedCopy[language].logs}</Link><Link className="manga-button" href={`${adminBasePath}/novel-logs`}>{novelRequestLogCopy[language].title}</Link></div>
      <nav aria-label={copy.fields.replace("{count}", String(settings.length))} className="flex gap-1 overflow-x-auto rounded-2xl border border-neutral-200 bg-white p-1.5 dark:border-neutral-800 dark:bg-neutral-950">
        {groups.map(({ key, icon: Icon }) => <button key={key} type="button" onClick={() => { setActiveGroup(key); setFeedback(false); setError(null); setInvalidNumber(null); setInvalidNovelUrl(false); }} aria-pressed={activeGroup === key} className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium transition ${activeGroup === key ? "bg-neutral-950 text-white shadow-sm dark:bg-white dark:text-neutral-950" : "text-neutral-500 hover:bg-neutral-100 hover:text-neutral-950 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white"}`}><Icon className="h-4 w-4 shrink-0" /><span className="whitespace-nowrap">{copy[key]}</span></button>)}
      </nav>
      <form noValidate onSubmit={save} className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 p-5 dark:border-neutral-800 sm:px-6">
          <h2 className="text-lg font-semibold tracking-tight">{copy[active.key]}</h2>
          <button type="submit" disabled={saving || isPending} className="inline-flex items-center justify-center gap-2 rounded-xl bg-neutral-950 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-wait disabled:opacity-60 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{saving ? copy.saving : copy.save}</button>
        </div>
        <div className="p-5 sm:p-6">
          {feedback ? <div role="status" className="mb-6 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300"><CheckCircle2 className="h-4 w-4 shrink-0" />{copy.saved}</div> : null}
          {error ? <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{adminAuthCopy[language].errors[error]}</div> : null}
          {invalidNovelUrl ? <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{copy.invalidNovelUrl}</div> : null}
          {invalidNumber ? <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{copy.invalidNumber.replace("{label}", getSettingCopy(invalidNumber, language).label).replace("{min}", invalidNumber === "aiSuggestThreshold" ? "0" : "1")}</div> : null}
          <div className="grid gap-x-7 gap-y-6 md:grid-cols-2">
            {active.fields.map((name) => {
              const field = settingDefinitions[name].key;
              const setting = settingMap.get(field);
              if (!setting) return null;
              const currentValue = values[field] ?? "";
              const text = getSettingCopy(name, language);
              const isPrompt = field.includes("prompt");
              const isList = Array.isArray(setting.value);
              const isBoolean = typeof setting.value === "boolean";
              const isNumber = typeof setting.value === "number";
              const id = `setting-${name}`;
              return <div key={field} className={isPrompt || isList ? "min-w-0 md:col-span-2" : "min-w-0"}>
                {isBoolean ? <div className="flex h-full items-start justify-between gap-4 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800"><div><label id={`${id}-label`} htmlFor={id} className="text-sm font-medium">{text.label}</label><p id={`${id}-hint`} className="mt-1.5 text-xs leading-5 text-neutral-500 dark:text-neutral-400">{text.hint}</p><p className={`mt-2 text-xs font-medium ${currentValue === "true" ? "text-emerald-700 dark:text-emerald-400" : "text-neutral-400"}`}>{currentValue === "true" ? copy.enabled : copy.disabled}</p></div><button id={id} type="button" role="switch" aria-checked={currentValue === "true"} aria-labelledby={`${id}-label`} aria-describedby={`${id}-hint`} onClick={() => updateValue(field, currentValue === "true" ? "false" : "true")} className={`relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-600 ${currentValue === "true" ? "bg-emerald-600" : "bg-neutral-300 dark:bg-neutral-700"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all ${currentValue === "true" ? "left-[18px]" : "left-0.5"}`} /></button></div> : <><label htmlFor={id} className="mb-2 flex items-center gap-2 text-sm font-medium">{text.label}{setting.isSecret ? <KeyRound className="h-3.5 w-3.5 text-neutral-400" /> : null}</label>
                  {name === "captchaProvider" ? <Select id={id} value={currentValue} onValueChange={value => updateValue(field, value)} aria-describedby={`${id}-hint`} className={inputClass}><option value="none">{copy.none}</option><option value="turnstile">Cloudflare Turnstile</option><option value="hcaptcha">hCaptcha</option></Select> : isPrompt || isList ? <textarea id={id} value={currentValue} onChange={(event) => updateValue(field, event.target.value)} aria-describedby={`${id}-hint`} rows={isPrompt ? 5 : 4} className={`${inputClass} resize-y font-mono text-xs leading-6`} /> : <input id={id} aria-invalid={invalidNumber === name || (name === "novelFulltextApiUrl" && invalidNovelUrl) || (name === "adminPath" && (error === "path" || error === "reservedPath"))} value={currentValue} onChange={(event) => updateValue(field, event.target.value)} aria-describedby={`${id}-hint`} type={setting.isSecret || (name === "coreProxy" && currentValue.includes("@")) ? "password" : isNumber ? "number" : "text"} min={isNumber ? (name === "aiSuggestThreshold" ? 0 : 1) : undefined} step={isNumber ? 1 : undefined} required={isNumber || name === "adminPath"} autoComplete={setting.isSecret ? "new-password" : "off"} placeholder={setting.isSecret ? copy.secretPlaceholder : undefined} className={inputClass} />}
                  <p id={`${id}-hint`} className="mt-2 text-xs leading-5 text-neutral-500 dark:text-neutral-400">{text.hint}</p></>}
              </div>;
            })}
          </div>
          {active.key === "novel" ? <Link className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400" href={`/?type=novel&lang=${language}`}><BookOpen className="h-4 w-4" />{copy.novel}</Link> : null}
          {active.key === "core" ? <div className="mt-6 flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"><Info className="mt-0.5 h-4 w-4 shrink-0" />{copy.restart}</div> : null}
        </div>
        <footer className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-neutral-200 bg-neutral-50/60 px-5 py-3 text-xs text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900/30 sm:px-6"><span className={`inline-flex items-center gap-2 ${dirty ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400"}`}><span className={`h-1.5 w-1.5 rounded-full ${dirty ? "bg-amber-500" : "bg-emerald-500"}`} />{dirty ? copy.changes : copy.upToDate}</span>{active.fields.some((name) => settingMap.get(settingDefinitions[name].key)?.isSecret) ? <span>{copy.secretNote}</span> : null}</footer>
      </form>
    </div>
  );
}

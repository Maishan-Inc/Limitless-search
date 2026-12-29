"use client";
import { fetchSiteApi } from "@/lib/site-api";

import { useState, type FormEvent } from "react";
import { Check, Copy, ExternalLink, Fingerprint, KeyRound, LoaderCircle, ShieldCheck } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { memberCopy, memberError } from "@/lib/member-i18n";
import type { OAuthSettings } from "@/lib/member-types";

type Configuration = { settings: OAuthSettings; secretConfigured: boolean; callbackUrl: string };
type Endpoints = { authorization_endpoint: string; token_endpoint: string; userinfo_endpoint: string; jwks_uri: string };
const inputClass = "mt-2 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-neutral-600 dark:border-neutral-800 dark:bg-neutral-950 dark:focus:border-neutral-400";

export function AdminOAuthSettings({ configuration }: { configuration: Configuration }) {
  const { language } = useLanguage();
  const copy = memberCopy(language);
  const [settings, setSettings] = useState(configuration.settings);
  const [secretConfigured, setSecretConfigured] = useState(configuration.secretConfigured);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [endpoints, setEndpoints] = useState<Endpoints | null>(null);
  const [copied, setCopied] = useState("");
  const callback = `${settings.siteUrl.trim().replace(/\/+$/, "")}/api/auth/oauth/callback`;
  const discovery = `${settings.issuer.trim().replace(/\/+$/, "")}/.well-known/openid-configuration`;
  const fields = [{ code: "openid", label: copy.fieldIdentity }, { code: "profile", label: copy.fieldProfile }, { code: "email", label: copy.email }, { code: "groups", label: copy.fieldGroups }, { code: "level", label: copy.fieldLevel }];

  function update<K extends keyof OAuthSettings>(key: K, value: OAuthSettings[K]) {
    setSettings(previous => ({ ...previous, [key]: value }));
    setSaved(false);
    setError("");
    if (key === "issuer") setEndpoints(null);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(""); setSaved(false);
    try {
      const response = await fetchSiteApi("/api/admin/oauth", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "network");
      setSettings(result.settings); setSecretConfigured(result.secretConfigured); setSaved(true);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "network"); }
    finally { setBusy(false); }
  }

  async function check() {
    if (checking) return;
    setChecking(true); setError(""); setEndpoints(null);
    try {
      const response = await fetchSiteApi("/api/admin/oauth/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ issuer: settings.issuer }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "network");
      setEndpoints(result.discovery);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "network"); }
    finally { setChecking(false); }
  }

  async function copyValue(value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(value); }
    catch { setError("network"); }
  }

  const endpointRow = (label: string, value: string) => <div key={label} className="grid items-center gap-2 border-b border-neutral-100 py-4 last:border-b-0 dark:border-neutral-800 sm:grid-cols-[180px_minmax(0,1fr)]"><dt className="text-xs text-neutral-500">{label}</dt><dd className="flex min-w-0 items-center gap-2"><code className="min-w-0 flex-1 break-all text-[11px] leading-5">{value}</code><button type="button" onClick={() => void copyValue(value)} aria-label={`${copy.copy} ${label}`} className="shrink-0 rounded-lg p-2 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900">{copied === value ? <Check size={14} /> : <Copy size={14} />}</button></dd></div>;

  return <div className="max-w-5xl space-y-5">
    <p className="text-sm leading-6 text-neutral-500 dark:text-neutral-400">{copy.oauthIntro}</p>
    <div className="flex gap-3 rounded-xl border border-neutral-200 bg-white p-5 text-xs leading-6 text-neutral-500 dark:border-neutral-800 dark:bg-neutral-950"><Fingerprint size={22} className="mt-0.5 shrink-0" /><p>{copy.setupHint}</p></div>
    <form onSubmit={save} className="space-y-5">
      <fieldset disabled={busy || checking} className="space-y-5">
      <section className="rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-100 px-5 py-4 dark:border-neutral-800"><h2 className="flex items-center gap-2 text-sm font-semibold"><KeyRound size={16} />{copy.oauth}</h2><label className="flex cursor-pointer items-center gap-2 text-xs font-medium"><input type="checkbox" checked={settings.enabled} onChange={event => update("enabled", event.target.checked)} className="h-4 w-4 accent-black dark:accent-white" />{copy.enable}</label></div>
        <div className="grid gap-5 p-5 sm:grid-cols-2">
          <label className="text-xs font-medium">{copy.providerName}<input required maxLength={80} value={settings.providerName} onChange={event => update("providerName", event.target.value)} className={inputClass} autoComplete="off" /></label>
          <label className="text-xs font-medium">{copy.siteUrl}<input required type="url" value={settings.siteUrl} onChange={event => update("siteUrl", event.target.value)} className={inputClass} placeholder="https://search.freeanime.org" autoComplete="url" /></label>
          <label className="text-xs font-medium sm:col-span-2">{copy.issuer}<div className="flex flex-wrap items-center gap-2"><input required type="url" value={settings.issuer} onChange={event => update("issuer", event.target.value)} className={`${inputClass} min-w-48 flex-1`} placeholder="https://freeanime.org" autoComplete="url" /><button type="button" disabled={checking || busy} onClick={() => void check()} className="mt-2 inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-neutral-200 px-4 py-2.5 text-xs font-medium hover:bg-neutral-50 disabled:opacity-40 dark:border-neutral-800 dark:hover:bg-neutral-900">{checking ? <LoaderCircle size={14} className="animate-spin" /> : <ShieldCheck size={14} />}{checking ? copy.checking : copy.check}</button></div></label>
          <label className="text-xs font-medium">Client ID<input required={settings.enabled} maxLength={256} value={settings.clientId} onChange={event => update("clientId", event.target.value)} className={`${inputClass} font-mono`} autoComplete="off" /></label>
          <label className="text-xs font-medium">Client Secret{secretConfigured && <span className="ml-2 text-[10px] font-normal text-neutral-400">{copy.secretConfigured}</span>}<input type="password" required={settings.enabled && !secretConfigured} maxLength={4096} value={settings.clientSecret} onChange={event => update("clientSecret", event.target.value)} className={`${inputClass} font-mono`} placeholder={secretConfigured ? copy.secretPlaceholder : "Client Secret"} autoComplete="new-password" /></label>
        </div>
      </section>
      <section className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-950"><h2 className="text-sm font-semibold">{copy.fields}</h2><div className="mt-4 grid gap-3 sm:grid-cols-2">{fields.map(field => <label key={field.code} className="flex items-center gap-3 rounded-lg border border-neutral-100 p-3 text-xs dark:border-neutral-800"><input type="checkbox" disabled={field.code === "openid"} checked={settings.scopes.includes(field.code)} onChange={event => update("scopes", event.target.checked ? [...settings.scopes, field.code] : settings.scopes.filter(scope => scope !== field.code))} className="h-4 w-4 shrink-0 accent-black dark:accent-white" /><span className="flex-1">{field.label}</span><code className="text-[10px] text-neutral-400">{field.code}</code></label>)}</div><p className="mt-4 text-xs leading-6 text-neutral-400">{copy.fieldHint}</p></section>
      <section className="rounded-xl border border-neutral-200 bg-white px-5 dark:border-neutral-800 dark:bg-neutral-950"><dl>{endpointRow(copy.callback, callback)}{endpointRow("OIDC Discovery", discovery)}{endpoints && <>{endpointRow("Authorization Endpoint", endpoints.authorization_endpoint)}{endpointRow("Token Endpoint", endpoints.token_endpoint)}{endpointRow("User Endpoint", endpoints.userinfo_endpoint)}{endpointRow("JWKS", endpoints.jwks_uri)}</>}</dl>{endpoints && <p role="status" className="mb-4 flex items-center gap-2 text-xs text-neutral-500"><ShieldCheck size={14} />{copy.checkPassed}<a href={discovery} target="_blank" rel="noopener noreferrer" aria-label="OIDC Discovery" className="ml-auto rounded p-1"><ExternalLink size={14} /></a></p>}</section>
      </fieldset>
      {error && <p role="alert" className="rounded-lg border border-neutral-200 p-4 text-sm dark:border-neutral-800">{memberError(copy, error)}</p>}
      <div className="flex flex-wrap items-center gap-4"><button type="submit" disabled={busy || checking} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-black px-6 py-2.5 text-sm font-medium text-white disabled:opacity-40 dark:bg-white dark:text-black">{busy && <LoaderCircle size={15} className="animate-spin" />}{busy ? copy.saving : copy.save}</button>{saved && <span role="status" className="flex items-center gap-2 text-xs text-neutral-500"><Check size={14} />{copy.saved}</span>}<p className="text-xs leading-6 text-neutral-400">{copy.reconnect}</p></div>
    </form>
  </div>;
}

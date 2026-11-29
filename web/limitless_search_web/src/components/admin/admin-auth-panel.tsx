"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2, LockKeyhole, ShieldCheck } from "lucide-react";
import { AdminWordmark } from "@/components/admin/admin-wordmark";
import { LanguageSelect } from "@/components/language-select";
import { adminAuthCopy, classifyAdminError, isValidAdminEmail, type AdminErrorKey } from "@/lib/admin-auth-i18n";
import type { AdminBootstrapState } from "@/lib/admin-preview";
import { languageToLocale, useLanguage } from "@/lib/i18n";

declare global {
  interface Window {
    turnstile?: { render: (el: HTMLElement, options: Record<string, unknown>) => void };
    hcaptcha?: { render: (el: HTMLElement, options: Record<string, unknown>) => void };
  }
}

type AdminAuthPanelProps = { bootstrap: AdminBootstrapState; adminBasePath?: string };

const loadCaptchaScript = (provider: AdminBootstrapState["captchaProvider"]) =>
  new Promise<void>((resolve, reject) => {
    if (provider === "none" || (provider === "turnstile" ? window.turnstile : window.hcaptcha)) {
      resolve();
      return;
    }
    const scriptId = `admin-${provider}-script`;
    const existing = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("captchaLoad")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.id = scriptId;
    script.async = true;
    script.defer = true;
    script.src = provider === "turnstile"
      ? "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
      : "https://js.hcaptcha.com/1/api.js?render=explicit";
    script.onload = () => resolve();
    script.onerror = () => { script.remove(); reject(new Error("captchaLoad")); };
    document.body.appendChild(script);
  });

export function AdminAuthPanel({ bootstrap, adminBasePath = "/admin" }: AdminAuthPanelProps) {
  const { language } = useLanguage();
  const copy = adminAuthCopy[language];
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<AdminErrorKey | null>(null);
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReady, setCaptchaReady] = useState(false);
  const captchaContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.title = `${bootstrap.setupRequired ? copy.create : copy.signIn} | FREEANIME.ORG`;
  }, [bootstrap.setupRequired, copy.create, copy.signIn]);

  useEffect(() => {
    let cancelled = false;
    const renderCaptcha = async () => {
      if (bootstrap.captchaProvider === "none" || !bootstrap.siteKeyPresent || !bootstrap.siteKey || !captchaContainerRef.current) return;
      try {
        await loadCaptchaScript(bootstrap.captchaProvider);
        if (cancelled || !captchaContainerRef.current) return;
        setCaptchaToken(null);
        setCaptchaReady(false);
        captchaContainerRef.current.innerHTML = "";
        const options = {
          sitekey: bootstrap.siteKey,
          language: languageToLocale(language),
          hl: languageToLocale(language),
          callback: (token: string) => { if (!cancelled) { setCaptchaToken(token); setCaptchaReady(true); setError(null); } },
          "expired-callback": () => { if (!cancelled) { setCaptchaToken(null); setCaptchaReady(false); } },
          "error-callback": () => { if (!cancelled) { setCaptchaToken(null); setCaptchaReady(false); setError("captchaLoad"); } },
        };
        if (bootstrap.captchaProvider === "turnstile") window.turnstile?.render(captchaContainerRef.current, options);
        else window.hcaptcha?.render(captchaContainerRef.current, options);
      } catch {
        if (!cancelled) setError("captchaLoad");
      }
    };
    void renderCaptcha();
    return () => { cancelled = true; };
  }, [bootstrap.captchaProvider, bootstrap.siteKey, bootstrap.siteKeyPresent, language]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!email.trim() || !password) { setError("required"); return; }
    if (!isValidAdminEmail(email)) { setError("invalidEmail"); return; }
    if (bootstrap.captchaProvider !== "none" && !captchaToken) { setError("captcha"); return; }
    setLoading(true);
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password, captchaToken }),
      });
      const json = (await response.json().catch(() => ({}))) as { message?: string };
      if (!response.ok) { setError(classifyAdminError(json.message, response.status)); return; }
      window.location.href = `${adminBasePath}/dashboard`;
    } catch { setError("network"); }
    finally { setLoading(false); }
  };

  const inputClass = "w-full rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-500/10 dark:border-neutral-700 dark:bg-neutral-900 dark:focus:border-emerald-500";

  return (
    <main className="min-h-screen bg-[#f7f8fa] text-neutral-950 dark:bg-[#0d0f12] dark:text-neutral-50">
      <div className="mx-auto max-w-7xl px-5 py-6 sm:px-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-600">
            <AdminWordmark />
          </Link>
          <LanguageSelect label={copy.language} />
        </header>
        <div className="flex min-h-[calc(100vh-7rem)] items-center py-10">
          <section className="mx-auto w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-950 sm:p-9">
            <div className="mb-7 flex h-11 w-11 items-center justify-center rounded-xl bg-neutral-100 dark:bg-neutral-900"><LockKeyhole className="h-5 w-5" /></div>
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{copy.console}</p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight">{bootstrap.setupRequired ? copy.setupTitle : copy.signIn}</h1>
            {bootstrap.setupRequired ? <Link href="/install" className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-950 px-5 py-3 text-sm font-semibold text-white dark:bg-white dark:text-neutral-950">{copy.create}<ArrowRight className="h-4 w-4" /></Link> : <form noValidate className="mt-7 space-y-5" onSubmit={handleSubmit}>
              <div><label htmlFor="admin-email" className="mb-2 block text-sm font-medium">{copy.email}</label><input id="admin-email" type="email" name="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="admin@example.com" className={inputClass} /></div>
              <div><label htmlFor="admin-password" className="mb-2 block text-sm font-medium">{copy.password}</label><input id="admin-password" type="password" name="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder={copy.passwordPlaceholder} className={inputClass} /></div>
              {bootstrap.captchaProvider !== "none" ? <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-900/50"><p className="flex items-center gap-2 text-sm font-medium"><ShieldCheck className="h-4 w-4 text-emerald-600" />{copy.captcha}</p><p className="mt-2 text-xs leading-5 text-neutral-500 dark:text-neutral-400">{bootstrap.siteKeyPresent ? copy.captchaEnabled : copy.captchaMissing}</p>{bootstrap.siteKeyPresent ? <div className="mt-3"><div ref={captchaContainerRef} className="flex min-h-[78px] justify-center" />{!captchaReady ? <p className="mt-2 flex items-center justify-center gap-2 text-xs text-neutral-500"><Loader2 className="h-3 w-3 animate-spin" />{copy.captchaLoading}</p> : <p className="mt-2 flex justify-center text-emerald-600"><Check className="h-4 w-4" aria-label={copy.captcha} /></p>}</div> : null}</div> : null}
              {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{copy.errors[error]}</div> : null}
              <button type="submit" disabled={loading} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-wait disabled:opacity-60 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200">{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{loading ? copy.signingIn : copy.signIn}{!loading ? <ArrowRight className="h-4 w-4" /> : null}</button>
            </form>}
            <Link href="/" className="mt-6 flex items-center justify-center gap-2 text-sm text-neutral-500 transition hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white"><ArrowLeft className="h-4 w-4" />{copy.backHome}</Link>
          </section>
        </div>
      </div>
    </main>
  );
}

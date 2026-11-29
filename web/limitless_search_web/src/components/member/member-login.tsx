"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Fingerprint, LoaderCircle } from "lucide-react";
import { useLanguage, type Language } from "@/lib/i18n";
import { useLanguageStore } from "@/components/language-provider";
import { memberCopy, memberError } from "@/lib/member-i18n";
import { Navbar } from "@/components/navbar";
import { SiteCopyright } from "@/components/site-copyright";
import { LoginCoverWall } from "./login-cover-wall";
import { MemberCaptchaDialog } from "./member-captcha-dialog";
import type { LoginCaptchaConfig } from "@/lib/member-captcha-types";

type LoginAttempt = { id: number; language: Language; returnTo: string; controller: AbortController; submitting: boolean };
type LoginChallenge = { attempt: LoginAttempt; config: LoginCaptchaConfig };
async function readLoginResponse(response: Response): Promise<Record<string, unknown>> {
  const json: unknown = await response.json();
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("captcha_unavailable");
  const value = json as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof value.error === "string" ? value.error : "captcha_unavailable");
  return value;
}
function readCaptchaConfig(value: Record<string, unknown>): LoginCaptchaConfig {
  if (value.enabled === false && value.provider === "off") return { enabled: false, provider: "off" };
  if (value.enabled !== true || typeof value.provider !== "string" || !["turnstile", "hcaptcha", "recaptcha", "geetest_v4"].includes(value.provider)) throw new Error("captcha_unavailable");
  if (value.provider === "geetest_v4" ? typeof value.captchaId !== "string" || !value.captchaId : typeof value.siteKey !== "string" || !value.siteKey) throw new Error("captcha_unavailable");
  return { enabled: true, provider: value.provider as LoginCaptchaConfig["provider"], siteKey: typeof value.siteKey === "string" ? value.siteKey : undefined, captchaId: typeof value.captchaId === "string" ? value.captchaId : undefined, sessionId: typeof value.sessionId === "string" ? value.sessionId : undefined };
}

export function MemberLogin({ enabled, providerName, returnTo, error }: { enabled: boolean; providerName: string; returnTo: string; error?: string }) {
  const { language } = useLanguage(), copy = memberCopy(language);
  const languageStore = useLanguageStore();
  const pending = useRef<LoginAttempt | null>(null), sequence = useRef(0);
  const loginButton = useRef<HTMLButtonElement>(null);
  const [challenge, setChallenge] = useState<LoginChallenge | null>(null);
  const [busy, setBusy] = useState<"idle" | "config" | "verify">("idle");
  const [loginError, setLoginError] = useState(error || ""), [challengeError, setChallengeError] = useState("");
  const current = useCallback((attempt: LoginAttempt) => pending.current === attempt && !attempt.controller.signal.aborted && languageStore.getState().language === attempt.language, [languageStore]);
  const cancel = useCallback(() => {
    pending.current?.controller.abort();
    pending.current = null;
    setChallenge(null);
    setChallengeError("");
    setBusy("idle");
  }, []);
  useEffect(() => () => cancel(), [language, returnTo, enabled, providerName, cancel]);

  const submit = useCallback(async (attempt: LoginAttempt, captchaToken: string, sessionId: string | undefined, inDialog: boolean) => {
    if (!current(attempt) || attempt.submitting) return;
    attempt.submitting = true;
    setBusy("verify");
    try {
      const query = new URLSearchParams({ returnTo: attempt.returnTo, lang: attempt.language });
      const response = await fetch(`/api/auth/oauth/start?${query}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ captchaToken, sessionId }), signal: attempt.controller.signal });
      const result = await readLoginResponse(response);
      if (!current(attempt)) return;
      if (typeof result.authorizationUrl !== "string") throw new Error("configuration");
      const authorization = new URL(result.authorizationUrl);
      if (!["http:", "https:"].includes(authorization.protocol)) throw new Error("configuration");
      window.location.assign(authorization.href);
    } catch (error) {
      if (!current(attempt)) return;
      attempt.submitting = false;
      const code = error instanceof Error ? error.message : "captcha_unavailable";
      if (inDialog) setChallengeError(code);
      else { pending.current = null; setLoginError(code); }
      setBusy("idle");
    }
  }, [current]);

  const start = useCallback(async (retry = false) => {
    if (!enabled || (pending.current && !retry)) return;
    if (retry) pending.current?.controller.abort();
    const attempt: LoginAttempt = { id: ++sequence.current, language: languageStore.getState().language, returnTo, controller: new AbortController(), submitting: false };
    pending.current = attempt;
    setLoginError("");
    setChallengeError("");
    setBusy("config");
    try {
      const query = new URLSearchParams({ lang: attempt.language });
      const config = readCaptchaConfig(await readLoginResponse(await fetch(`/api/auth/captcha/config?${query}`, { credentials: "same-origin", cache: "no-store", signal: attempt.controller.signal })));
      if (!current(attempt)) return;
      if (config.enabled) { setChallenge({ attempt, config }); setBusy("idle"); }
      else { setChallenge(null); await submit(attempt, "", undefined, false); }
    } catch (error) {
      if (!current(attempt)) return;
      const code = error instanceof Error ? error.message : "captcha_unavailable";
      if (retry) setChallengeError(code);
      else { pending.current = null; setLoginError(code); }
      setBusy("idle");
    }
  }, [enabled, languageStore, returnTo, current, submit]);

  const verified = useCallback((token: string) => {
    if (challenge) void submit(challenge.attempt, token, challenge.config.sessionId, true);
  }, [challenge, submit]);
  const failed = useCallback((code: string) => {
    if (challenge && current(challenge.attempt) && !challenge.attempt.submitting) setChallengeError(code);
  }, [challenge, current]);
  const retry = useCallback(() => { void start(true); }, [start]);
  const restoreFocus = useCallback(() => loginButton.current?.focus(), []);

  return <><div inert={Boolean(challenge)} className="member-login-page">
    <LoginCoverWall />
    <Navbar />
    <main className="member-login-stage">
      <section className="member-login-card" aria-labelledby="member-login-title">
        <Fingerprint className="member-login-symbol" size={36} strokeWidth={1.5} aria-hidden="true" />
        <h1 id="member-login-title">{copy.login}</h1>
        {loginError && <p role="alert" className="member-login-error">{memberError(copy, loginError)}</p>}
        {enabled ? <button ref={loginButton} type="button" onClick={() => { void start(); }} disabled={busy !== "idle" || Boolean(challenge)} aria-busy={busy !== "idle"} className="member-login-submit">{busy !== "idle" && <LoaderCircle size={17} className="shrink-0 animate-spin" aria-hidden="true" />}<span>{busy === "config" ? copy.captchaLoading : busy === "verify" ? copy.captchaVerifying : copy.continueWith.replace("{provider}", providerName)}</span>{busy === "idle" && <ArrowRight className="shrink-0" size={16} aria-hidden="true" />}</button> : <p className="member-login-unavailable">{copy.disabled}</p>}
        {enabled && <p className="member-login-privacy">{copy.privacy}</p>}
        <Link className="member-login-home" href={`/?lang=${language}`}>{copy.home}</Link>
      </section>
      <footer className="member-login-footer"><SiteCopyright /></footer>
    </main>
  </div>{challenge && <MemberCaptchaDialog config={challenge.config} language={language} challengeId={challenge.attempt.id} busy={busy !== "idle"} error={challengeError} onVerified={verified} onError={failed} onRetry={retry} onClose={cancel} restoreFocus={restoreFocus} />}</>;
}

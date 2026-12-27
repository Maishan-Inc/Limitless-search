"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLanguage } from "@/lib/i18n";
import type { HomeSearchType } from "@/lib/home-search";
import type { CaptchaProvider } from "@/lib/captcha";
import dynamic from "next/dynamic";

const MemberCaptchaDialog = dynamic(() => import("./member/member-captcha-dialog").then(mod => mod.MemberCaptchaDialog), { ssr: false });

// Key this component by the submitted search, including attempts and history navigation.
export function SearchCaptcha({ type, keyword, provider, siteKey, onCancel, children }: {
  type: HomeSearchType;
  keyword: string;
  provider: CaptchaProvider;
  siteKey: string;
  onCancel: () => void;
  children: (ticket: string) => ReactNode;
}) {
  const { language } = useLanguage();
  const [ticket, setTicket] = useState<string>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [cancelled, setCancelled] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const config = useMemo(() => ({ enabled: provider !== "none", provider: provider === "none" ? "off" as const : provider, siteKey }), [provider, siteKey]);
  useEffect(() => () => pending.current?.abort(), []);
  const cancel = useCallback(() => {
    pending.current?.abort();
    setCancelled(true);
    onCancel();
  }, [onCancel]);
  const restoreFocus = useCallback(() => {
    document.querySelector<HTMLInputElement>(".home-search-form input[type=search]")?.focus({ preventScroll: true });
  }, []);
  const verify = useCallback(async (token: string) => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    try {
      const response = await fetch("/api/search/captcha", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, keyword, token }), signal: controller.signal,
        cache: "no-store", redirect: "error", mode: "same-origin",
      });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (response.ok && typeof data?.ticket === "string") setTicket(data.ticket);
      else setError(response.status === 403 ? "captcha_failed" : "captcha_unavailable");
    } catch { if (!controller.signal.aborted) setError("captcha_unavailable"); }
    finally { pending.current = null; if (!controller.signal.aborted) setBusy(false); }
  }, [type, keyword]);

  if (cancelled) return null;
  if (provider === "none" || ticket !== undefined) return children(ticket ?? "");
  return <MemberCaptchaDialog search config={config} language={language} challengeId={attempt}
    busy={busy} error={siteKey ? error : "captcha_unavailable"} onVerified={verify} onError={setError}
    onRetry={() => { setError(""); setAttempt(n => n + 1); }} onClose={cancel} restoreFocus={restoreFocus} />;
}

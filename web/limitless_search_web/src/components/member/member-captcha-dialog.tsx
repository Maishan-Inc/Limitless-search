"use client";

import { useEffect, useId, useRef, useState } from "react";
import "./captcha-dialog.css";
import { createPortal } from "react-dom";
import { LoaderCircle, X } from "lucide-react";
import { useTheme } from "next-themes";
import type { Language } from "@/lib/i18n";
import { fetchSiteApi } from "@/lib/site-api";
import type { LoginCaptchaConfig } from "@/lib/member-captcha-types";
import { memberCopy, memberError } from "@/lib/member-i18n";

type Provider = Exclude<LoginCaptchaConfig["provider"], "off">;
type WidgetID = string | number;
type RenderAPI = {
  render: (element: HTMLElement, options: Record<string, unknown>) => WidgetID;
  remove?: (id: WidgetID) => void;
  reset?: (id: WidgetID) => void;
};
type GeetestWidget = {
  appendTo: (element: HTMLElement) => void;
  onSuccess: (callback: () => void) => void;
  onError: (callback: () => void) => void;
  onClose: (callback: () => void) => void;
  getValidate: () => Record<string, unknown> | false;
  destroy: () => void;
};
type GeetestAPI = (options: Record<string, unknown>, callback: (widget: GeetestWidget) => void) => void;
type CaptchaWindow = Window & {
  turnstile?: RenderAPI;
  hcaptcha?: RenderAPI;
  grecaptcha?: RenderAPI;
  initGeetest4?: GeetestAPI;
};

const scripts: Record<Provider, string> = {
  turnstile: "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit",
  hcaptcha: "https://js.hcaptcha.com/1/api.js?render=explicit",
  recaptcha: "https://www.google.com/recaptcha/api.js?render=explicit",
  geetest_v4: "https://static.geetest.com/v4/gt4.js",
};
const pendingScripts = new Map<Provider, Promise<RenderAPI | GeetestAPI>>();

function providerAPI(provider: Provider): RenderAPI | GeetestAPI | undefined {
  const host = window as CaptchaWindow;
  if (provider === "geetest_v4") return typeof host.initGeetest4 === "function" ? host.initGeetest4 : undefined;
  const api = provider === "turnstile" ? host.turnstile : provider === "hcaptcha" ? host.hcaptcha : host.grecaptcha;
  return api && typeof api.render === "function" ? api : undefined;
}

function loadProvider(provider: Provider): Promise<RenderAPI | GeetestAPI> {
  const ready = providerAPI(provider);
  if (ready) return Promise.resolve(ready);
  const pending = pendingScripts.get(provider);
  if (pending) return pending;
  const promise = new Promise<RenderAPI | GeetestAPI>((resolve, reject) => {
    const existing = Array.from(document.scripts).find(script => script.src === scripts[provider]);
    const script = existing || document.createElement("script");
    const cleanup = () => { clearInterval(interval); clearTimeout(timeout); script.removeEventListener("error", fail); };
    const fail = () => {
      cleanup();
      if (script.dataset.memberCaptchaSdk === provider) script.remove();
      reject(new Error("captcha_load_failed"));
    };
    script.addEventListener("error", fail, { once: true });
    const interval = setInterval(() => {
      const api = providerAPI(provider);
      if (api) { cleanup(); resolve(api); }
    }, 100);
    const timeout = setTimeout(fail, 12000);
    if (!existing) {
      script.src = scripts[provider];
      script.async = true;
      script.defer = true;
      script.dataset.memberCaptchaSdk = provider;
      document.head.appendChild(script);
    }
  }).finally(() => { pendingScripts.delete(provider); });
  pendingScripts.set(provider, promise);
  return promise;
}

function CaptchaWidget({ config, language, onVerified, onError }: {
  config: LoginCaptchaConfig;
  language: Language;
  onVerified: (token: string) => void;
  onError: (code: string) => void;
}) {
  const copy = memberCopy(language), { resolvedTheme } = useTheme();
  const container = useRef<HTMLDivElement>(null), viewport = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true), [scale, setScale] = useState(1);

  useEffect(() => {
    const element = viewport.current;
    if (!element || config.provider === "geetest_v4") return;
    const observer = new ResizeObserver(entries => {
      const mobile = config.provider === "turnstile" && window.innerWidth <= 720;
      setScale(Math.min(mobile ? window.innerWidth <= 300 ? 0.72 : 0.8 : 1, entries[0].contentRect.width / 304));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [config.provider]);

  useEffect(() => {
    const element = container.current;
    if (!element || config.provider === "off") return;
    let disposed = false, delivered = false, widgetID: WidgetID | undefined, renderAPI: RenderAPI | undefined, geetest: GeetestWidget | undefined;
    const fail = (code: string) => { if (!disposed && !delivered) onError(code); };
    const accept = (token: unknown) => {
      if (disposed || delivered) return;
      if (typeof token !== "string" || !token || token.length > 8192) { fail("captcha_failed"); return; }
      delivered = true;
      onVerified(token);
    };
    void loadProvider(config.provider).then(api => {
      if (disposed) return;
      if (config.provider === "geetest_v4") {
        if (typeof api !== "function") throw new Error();
        const languages: Record<Language, string> = { zh: "zho", "zh-TW": "zho-tw", en: "eng", ja: "jpn", ru: "rus", fr: "fra" };
        api({ captchaId: config.captchaId, product: "float", language: languages[language] }, widget => {
          if (disposed) { widget.destroy(); return; }
          geetest = widget;
          widget.onSuccess(() => accept(JSON.stringify(widget.getValidate() || {})));
          widget.onError(() => fail("captcha_load_failed"));
          widget.onClose(() => fail("captcha_expired"));
          widget.appendTo(element);
          setLoading(false);
        });
      } else {
        if (typeof api === "function") throw new Error();
        renderAPI = api;
        const options: Record<string, unknown> = {
          sitekey: config.siteKey,
          theme: resolvedTheme === "dark" ? "dark" : "light",
          callback: accept,
          "expired-callback": () => fail("captcha_expired"),
          "error-callback": () => fail("captcha_load_failed"),
        };
        if (config.provider === "turnstile") options.language = language === "zh" ? "zh-cn" : language === "zh-TW" ? "zh-tw" : language;
        widgetID = api.render(element, options);
        setLoading(false);
      }
    }).catch(() => { if (!disposed) { setLoading(false); fail("captcha_load_failed"); } });
    return () => {
      disposed = true;
      try {
        if (geetest) geetest.destroy();
        else if (renderAPI && widgetID !== undefined) {
          if (renderAPI.remove) renderAPI.remove(widgetID);
          else renderAPI.reset?.(widgetID);
        }
      } catch { /* The provider may already have removed its widget. */ }
      element.replaceChildren();
    };
  }, [config, language, resolvedTheme, onVerified, onError]);

  const height = config.provider === "turnstile" ? 65 : 78;
  return <div ref={viewport} className="captcha-widget relative grid w-full justify-items-center">
    {loading && <div className="absolute inset-0 flex items-center justify-center gap-2 bg-white text-xs text-neutral-500 dark:bg-neutral-950" role="status"><LoaderCircle className="animate-spin" size={15} />{copy.captchaLoading}</div>}
    <div style={{ width: config.provider === "geetest_v4" ? "100%" : 304 * scale, height: height * scale }}>
      <div ref={container} style={{ width: config.provider === "geetest_v4" ? "100%" : 304, minHeight: height, transform: `scale(${scale})`, transformOrigin: "top left" }} />
    </div>
  </div>;
}

function SessionInfo({ sessionId, language }: { sessionId?: string; language: Language }) {
  const copy = memberCopy(language);
  const [info, setInfo] = useState<{ sessionId: string; ip: string; country: string }>();
  useEffect(() => {
    const controller = new AbortController();
    void fetchSiteApi("/api/client-info", { signal: controller.signal }).then(async response => {
      if (response.ok) setInfo(await response.json());
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  let region = copy.captchaUnknown;
  if (info?.country && /^[A-Z]{2}$/.test(info.country)) {
    try { region = new Intl.DisplayNames(language, { type: "region" }).of(info.country) || region; }
    catch { region = info.country; }
  }
  return <div className="captcha-session-info">
    <div>{copy.captchaSession}: {sessionId || info?.sessionId || "—"}</div>
    <div><span>{copy.captchaRegion}: {region}</span><span>{copy.captchaIp}: {info?.ip && info.ip !== "unknown" ? info.ip : "—"}</span></div>
  </div>;
}

export function MemberCaptchaDialog({ search = false, config, language, challengeId, busy, error, onVerified, onError, onRetry, onClose, restoreFocus }: {
  config: LoginCaptchaConfig;
  language: Language;
  search?: boolean;
  challengeId: number;
  busy: boolean;
  error: string;
  onVerified: (token: string) => void;
  onError: (code: string) => void;
  onRetry: () => void;
  onClose: () => void;
  restoreFocus: () => void;
}) {
  const copy = memberCopy(language), titleId = useId(), descriptionId = useId();
  const dialog = useRef<HTMLElement>(null), closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButton.current?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); return; }
      if (event.key !== "Tab" || !dialog.current?.contains(document.activeElement)) return;
      const focusable = Array.from(dialog.current.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input, iframe, [tabindex="0"]'));
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      document.removeEventListener("keydown", keydown);
      document.body.style.overflow = overflow;
      requestAnimationFrame(restoreFocus);
    };
  }, [onClose, restoreFocus]);

  return createPortal(<div className="captcha-overlay" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId}
      className={search ? "captcha-dialog captcha-search" : "captcha-dialog"}>
      {search && <div className="captcha-brand">Onward WAF</div>}
      <button ref={closeButton} type="button" onClick={onClose} aria-label={copy.close} className="captcha-close">{search ? "×" : <X size={20} />}</button>
      <h2 id={titleId}>{copy.captchaTitle}</h2>
      <p id={descriptionId}>{copy.captchaIntro}</p>
      <SessionInfo sessionId={config.sessionId} language={language} />
      {busy ? <p role="status" className="captcha-progress"><LoaderCircle className="animate-spin" size={16} />{copy.captchaVerifying}</p>
        : error === "cloudflare_challenge" ? <div role="alert">{copy.siteChallenge} <button type="button" onClick={() => window.location.reload()}>{copy.retry}</button></div>
        : error ? <div role="alert">{memberError(copy, error)} <button type="button" onClick={onRetry}>{copy.retry}</button></div>
        : <CaptchaWidget key={challengeId} config={config} language={language} onVerified={onVerified} onError={onError} />}
      {search && <p className="captcha-footer">Powered by Onward WAF · 2026 Onward Inc.</p>}
    </section>
  </div>, document.body);
}

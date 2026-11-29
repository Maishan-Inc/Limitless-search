"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LoaderCircle, ShieldCheck, X } from "lucide-react";
import { useTheme } from "next-themes";
import type { Language } from "@/lib/i18n";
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
const providerNames: Record<LoginCaptchaConfig["provider"], string> = {
  off: "", turnstile: "Cloudflare Turnstile", hcaptcha: "hCaptcha", recaptcha: "reCAPTCHA", geetest_v4: "GeeTest",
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
    const observer = new ResizeObserver(entries => setScale(Math.min(1, entries[0].contentRect.width / 304)));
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

  return <div ref={viewport} className="relative grid w-full justify-items-center">
    {loading && <div className="absolute inset-0 flex items-center justify-center gap-2 bg-white text-xs text-neutral-500 dark:bg-neutral-950" role="status"><LoaderCircle className="animate-spin" size={15} />{copy.captchaLoading}</div>}
    <div style={{ width: config.provider === "geetest_v4" ? "100%" : 304 * scale, minHeight: 78 * scale }}>
      <div ref={container} style={{ width: config.provider === "geetest_v4" ? "100%" : 304, minHeight: 78, transform: `scale(${scale})`, transformOrigin: "top left" }} />
    </div>
  </div>;
}

export function MemberCaptchaDialog({ config, language, challengeId, busy, error, onVerified, onError, onRetry, onClose, restoreFocus }: {
  config: LoginCaptchaConfig;
  language: Language;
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

  return createPortal(<div className="fixed inset-0 z-[1400] grid place-items-center bg-black/65 px-4 py-6 backdrop-blur-md" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} className="relative grid max-h-[calc(100dvh-48px)] w-full max-w-md justify-items-center gap-5 overflow-y-auto rounded-3xl border border-neutral-200 bg-white px-6 py-8 text-center text-neutral-950 shadow-2xl dark:border-neutral-800 dark:bg-neutral-950 dark:text-white sm:px-9 sm:py-10">
      <button ref={closeButton} type="button" onClick={onClose} aria-label={copy.close} className="absolute right-3 top-3 rounded-full p-2 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-950 focus-visible:outline focus-visible:outline-2 dark:hover:bg-neutral-900 dark:hover:text-white"><X size={18} /></button>
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-neutral-200 dark:border-neutral-800"><ShieldCheck size={25} strokeWidth={1.5} /></span>
      <div><h2 id={titleId} className="text-xl font-semibold tracking-tight">{copy.captchaTitle}</h2><p id={descriptionId} className="mt-3 text-xs leading-6 text-neutral-500 dark:text-neutral-400">{copy.captchaIntro}</p></div>
      {busy ? <p role="status" className="flex min-h-[78px] items-center justify-center gap-2 text-xs text-neutral-500 dark:text-neutral-400"><LoaderCircle className="animate-spin" size={16} />{copy.captchaVerifying}</p>
        : error ? <div role="alert" className="min-h-[78px] text-xs leading-6 text-neutral-600 dark:text-neutral-300">{memberError(copy, error)}</div>
        : <CaptchaWidget key={challengeId} config={config} language={language} onVerified={onVerified} onError={onError} />}
      <div className="flex w-full items-center justify-center gap-3">
        <button type="button" onClick={onClose} className="min-h-10 rounded-xl border border-neutral-200 px-5 text-xs font-medium hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900">{copy.cancel}</button>
        {error && <button type="button" onClick={onRetry} disabled={busy} className="min-h-10 rounded-xl bg-black px-5 text-xs font-medium text-white hover:opacity-80 disabled:opacity-50 dark:bg-white dark:text-black">{copy.retry}</button>}
      </div>
      <p className="text-[10px] leading-5 text-neutral-400">{copy.captchaProvidedBy.replace("{provider}", providerNames[config.provider])}</p>
    </section>
  </div>, document.body);
}

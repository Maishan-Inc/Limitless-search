"use client";

import { SiteLogo } from "@/components/site-logo";

import { useEffect, useRef, useState } from "react";
import { ReaderDialog } from "./manga/reader/reader-dialog";
import { useLanguage } from "@/lib/i18n";
import { cookieCopy } from "@/lib/cookie-i18n";
import { siteCopy } from "@/lib/site-i18n";
import { COMMUNITY_LINKS } from "@/lib/site-links";
import "./cookie-preferences.css";

const storageKey = "mxanime_cookie_preferences";
const optional = ["functional", "performance", "targeting"] as const;
const defaults = { functional: false, performance: false, targeting: false };

function readPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
    return { functional: saved?.functional === true, performance: saved?.performance === true, targeting: saved?.targeting === true };
  } catch { return defaults; }
}

export function CookiePreferences({ close }: { close: () => void }) {
  const { language } = useLanguage(), copy = cookieCopy[language];
  const [choices, setChoices] = useState(readPreferences);
  const [failed, setFailed] = useState(false), [closing, setClosing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const dismiss = () => {
    if (closing) return;
    setClosing(true);
    timer.current = setTimeout(close, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 160);
  };
  const save = (all: boolean) => {
    const values = all ? { functional: true, performance: true, targeting: true } : choices;
    setChoices(values);
    try { localStorage.setItem(storageKey, JSON.stringify({ necessary: true, ...values })); dismiss(); }
    catch { setFailed(true); }
  };
  const labels = {
    functional: [copy.cookieFunctional, copy.cookieFunctionalDesc],
    performance: [copy.cookiePerformance, copy.cookiePerformanceDesc],
    targeting: [copy.cookieTargeting, copy.cookieTargetingDesc],
  };
  return <ReaderDialog title={copy.cookieTitle} descriptionId="cookie-description" close={dismiss}
    className={`consent-dialog${closing ? " closing" : ""}`} brand={<span className="site-footer-brand"><SiteLogo /></span>}>
    <div className="consent-intro"><h3>{copy.cookieOptions}</h3>
      <p id="cookie-description">{copy.cookieDescription}<a href={COMMUNITY_LINKS.privacy}>{siteCopy[language].footer.privacy}</a>{copy.cookieDescriptionEnd}</p>
    </div>
    <div className="consent-list">
      <label><span><strong>{copy.cookieNecessary}</strong><small>{copy.cookieAlways}</small></span><input type="checkbox" checked disabled /></label>
      {optional.map(key => <label key={key}><span><strong>{labels[key][0]}</strong><small>{labels[key][1]}</small></span>
        <input type="checkbox" checked={choices[key]} onChange={e => setChoices({ ...choices, [key]: e.target.checked })} /></label>)}
    </div>
    <div className="consent-actions"><button onClick={() => save(false)}>{copy.savePreferences}</button><button onClick={() => save(true)}>{copy.acceptAll}</button></div>
    {failed && <p role="alert">{copy.storageError}</p>}
    <p className="consent-powered">Powered by Cookie Pro © 2026 Maishan Inc.</p>
  </ReaderDialog>;
}

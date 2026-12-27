"use client";

import { SiteLogo } from "@/components/site-logo";

import { useState } from "react";
import { Star } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { COMMUNITY_LINKS, COMMUNITY_URL } from "@/lib/site-links";
import { siteCopy } from "@/lib/site-i18n";
import { CookiePreferences } from "./cookie-preferences";
import { footerSocialIcons } from "./footer-social-icons";
import { SiteCopyright } from "./site-copyright";

export function Footer() {
  const { language } = useLanguage();
  const copy = siteCopy[language].footer;
  const [preferences, setPreferences] = useState(false);

  return <>
    <footer className="site-footer">
      <div className="site-footer-shell">
        <div className="site-footer-top">
          <div className="site-footer-identity">
            <a className="site-footer-brand" href={COMMUNITY_URL} aria-label="FREEANIME.ORG"><SiteLogo /></a>
            <p>{copy.intro}</p>
            <div className="site-footer-social" aria-label={copy.social}>
              {footerSocialIcons.map(icon => <span key={icon.id} role="img" className="is-disabled" aria-label={icon.label} title={icon.label}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon.path} /></svg></span>)}
            </div>
          </div>
          <div className="site-footer-navigation">
            <nav className="site-footer-column" aria-label={copy.categories}>
              <h2>{copy.categories}</h2>
              {COMMUNITY_LINKS.categories.map((href, i) => <a key={href} href={href}>{copy.anime[i]}</a>)}
            </nav>
            <div className="site-footer-links">
              <nav className="site-footer-column" aria-label={copy.explore}>
                <h2>{copy.explore}</h2>
                <a href={COMMUNITY_LINKS.search} target="_blank" rel="noopener noreferrer">Limitless Search</a>
                <a href={COMMUNITY_LINKS.invitation}>{copy.invitation}</a>
              </nav>
              <nav className="site-footer-column" aria-label={copy.about}>
                <h2>{copy.about}</h2>
                <a href={COMMUNITY_LINKS.terms}>{copy.terms}</a>
                <a href={COMMUNITY_LINKS.privacy}>{copy.privacy}</a>
                <a href={COMMUNITY_LINKS.about}>{copy.aboutUs}</a>
              </nav>
            </div>
          </div>
        </div>
        <div className="site-footer-bottom">
          <div className="site-footer-utilities">
            <a className="site-footer-status" href={COMMUNITY_LINKS.status} lang="en"><span aria-hidden="true" />All systems normal.</a>
            <div className="site-footer-preferences">
              <button className="site-footer-cookies" type="button" aria-haspopup="dialog" onClick={() => setPreferences(true)}>
                <span className="site-cookie-pill" aria-hidden="true"><span>✓</span><span>×</span></span><span>{copy.cookies}</span>
              </button>
              <a className="site-footer-star" href={COMMUNITY_LINKS.star} target="_blank" rel="noopener noreferrer"><Star size={14} aria-hidden="true" />{copy.star}</a>
            </div>
          </div>
          <div className="site-footer-copyright" lang="en"><SiteCopyright /></div>
        </div>
      </div>
    </footer>
    {preferences && <CookiePreferences close={() => setPreferences(false)} />}
  </>;
}

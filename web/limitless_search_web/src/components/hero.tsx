"use client";

import { useLanguage } from "@/lib/i18n";
import { siteCopy } from "@/lib/site-i18n";

export function Hero({ children }: { children: React.ReactNode }) {
  const { language } = useLanguage(), copy = siteCopy[language];
  return <section className="home-hero">
    <div className="home-hero-content">
      <div className="home-hero-heading"><h1 className="home-hero-title">{copy.title}</h1><p className="home-hero-intro">{copy.intro}</p></div>
      <div className="home-hero-search">{children}</div>
    </div>
  </section>;
}

"use client";

import { Check, Copy } from "lucide-react";
import Image from "next/image";
import { useTheme } from "next-themes";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { getPublicCopy } from "@/lib/public-i18n";

const walletAddress = "EWc3cC8kXS3RdK2YhYE1gXX82iuZxqCMjqgMo2R5oXxf";
const advantageIcons = ["noad", "Languageimg", "golang", "next", "React"];

export function About() {
  const { t, language } = useLanguage(), ui = getPublicCopy(language);
  const { resolvedTheme } = useTheme();
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(walletAddress);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { setCopied(false); }
  };

  return <section id="about" className="home-about" aria-labelledby="home-about-title">
    <div className="home-about-intro">
      <h2 id="home-about-title">{t.about.title}</h2>
      <div><p>{t.about.content}</p><p>{t.about.contact}</p><p>{t.about.license}</p></div>
    </div>
    <div className="home-donation">
      <div><h3>{t.donate.title}</h3><p>{t.donate.noAds}</p><p>{t.donate.poweredBy}</p><p>{t.donate.description}</p></div>
      <div className="home-donation-method">
        <h4>{t.donate.supportedMethods}</h4><p>{t.donate.methodDesc}</p>
        <div className="home-donation-address">
          <code>{walletAddress}</code>
          <button type="button" onClick={handleCopy} aria-label={copied ? ui.copiedAddress : ui.copyAddress} title={copied ? ui.copiedAddress : ui.copyAddress}>
            {copied ? <Check size={18} /> : <Copy size={18} />}
          </button>
        </div>
        <p>{t.donate.addressNote}</p>
      </div>
    </div>
    <div className="home-advantages">
      <h3>{t.donate.advantagesTitle}</h3>
      <ul>{t.donate.advantages.map((label, i) => <li key={label}>
        {advantageIcons[i] && <Image src={`/img/${advantageIcons[i]}-${resolvedTheme === "dark" ? "bai" : "hei"}.svg`} alt="" width={28} height={28} />}
        {label}
      </li>)}</ul>
    </div>
  </section>;
}

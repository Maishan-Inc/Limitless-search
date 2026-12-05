"use client";

import Image from "next/image";
import { Check, Copy, HeartHandshake } from "lucide-react";
import { useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { getPublicCopy } from "@/lib/public-i18n";

const walletAddress = "EWc3cC8kXS3RdK2YhYE1gXX82iuZxqCMjqgMo2R5oXxf";

export function About() {
  const { t, language } = useLanguage();
  const ui = getPublicCopy(language);
  const addressRef = useRef<HTMLElement>(null);
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(walletAddress);
      setCopied(true);
    } catch {
      setCopied(false);
      const selection = window.getSelection();
      if (addressRef.current && selection) {
        const range = document.createRange();
        range.selectNodeContents(addressRef.current);
        selection.removeAllRanges();
        selection.addRange(range);
      }
    }
  };

  return <div className="home-project">
    <section id="about" className="home-project-about" aria-labelledby="home-about-title">
      <div>
        <h2 id="home-about-title">{t.about.title}</h2>
        <ul className="home-project-values">{["noad", "Languageimg"].map((logo, i) => <li key={logo}>
          <Image src={`/img/${logo}-hei.svg`} alt="" width={24} height={24} />{t.donate.advantages[i]}
        </li>)}</ul>
      </div>
      <div className="home-project-story"><p>{t.about.content}</p><p>{t.about.license}</p></div>
    </section>

    <section id="support" className="home-project-support" aria-labelledby="home-support-title">
      <div className="home-support-intro">
        <HeartHandshake size={32} strokeWidth={1.5} aria-hidden="true" />
        <h2 id="home-support-title">{t.donate.title}</h2>
        <p>{t.donate.description}</p><p>{t.donate.poweredBy}</p>
      </div>
      <div className="home-support-wallet">
        <h3>{t.donate.supportedMethods}</h3><p>{t.donate.methodDesc}</p>
        <code ref={addressRef} id="home-wallet">{walletAddress}</code>
        <button type="button" onClick={handleCopy} onBlur={() => setCopied(false)}>
          {copied ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}
          <span role="status">{copied ? ui.copiedAddress : ui.copyAddress}</span>
        </button>
      </div>
    </section>
  </div>;
}

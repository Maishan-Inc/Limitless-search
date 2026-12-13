"use client";

import Image from "next/image";
import { Check, Copy, HeartHandshake } from "lucide-react";
import { useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { getPublicCopy } from "@/lib/public-i18n";

const evmAddress = "0x82347473cbda908cBB2BDeF48E03Df2f10D7a9aD";
const wallets = [
  { id: "ethereum", network: "Ethereum Mainnet", logo: "/img/network-ethereum.png", address: evmAddress },
  { id: "solana", network: "Solana Mainnet Beta", logo: "/img/network-solana.svg", address: "6M83CC7fUjgtPyJoJP5bynf5HHpwzuPDMQ8osWLMReha" },
  { id: "base", network: "Base", logo: "/img/network-base.svg", address: evmAddress },
] as const;

function DonationWallet({ wallet }: { wallet: (typeof wallets)[number] }) {
  const { t, language } = useLanguage();
  const ui = getPublicCopy(language);
  const addressRef = useRef<HTMLElement>(null);
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(wallet.address);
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

  return <li className="home-support-wallet" data-network={wallet.id}>
    <div className="home-wallet-heading">
      <span className="home-wallet-logo"><Image src={wallet.logo} alt="" width={25} height={25} unoptimized /></span>
      <h4 id={`wallet-${wallet.id}`}>{wallet.network}</h4>
    </div>
    <p>{t.donate.networkOnly.replace("{network}", wallet.network)}
      {wallet.id === "base" && <span>{t.donate.ercTokens}</span>}
    </p>
    <code ref={addressRef} translate="no">{wallet.address}</code>
    <button type="button" aria-describedby={`wallet-${wallet.id}`} onClick={handleCopy} onBlur={() => setCopied(false)}>
      {copied ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}
      {copied ? ui.copiedAddress : ui.copyAddress}
    </button>
    <span className="sr-only" role="status">{copied && ui.copiedAddress}</span>
  </li>;
}

export function About() {
  const { t } = useLanguage();
  return <div className="home-project">
    <section id="about" className="home-project-about" aria-labelledby="home-about-title" data-home-reveal>
      <div>
        <h2 id="home-about-title">{t.about.title}</h2>
        <ul className="home-project-values">{["noad", "Languageimg"].map((logo, i) => <li key={logo}>
          <Image src={`/img/${logo}-hei.svg`} alt="" width={24} height={24} />{t.donate.advantages[i]}
        </li>)}</ul>
      </div>
      <div className="home-project-story"><p>{t.about.content}</p><p>{t.about.license}</p></div>
    </section>

    <section id="support" className="home-project-support" aria-labelledby="home-support-title" data-home-reveal>
      <div className="home-support-intro">
        <HeartHandshake size={32} strokeWidth={1.5} aria-hidden="true" />
        <h2 id="home-support-title">{t.donate.title}</h2>
        <p>{t.donate.description}</p><p>{t.donate.poweredBy}</p>
      </div>
      <div className="home-support-methods">
        <h3>{t.donate.supportedMethods}</h3>
        <ul>{wallets.map(wallet => <DonationWallet key={wallet.id} wallet={wallet} />)}</ul>
      </div>
    </section>
  </div>;
}

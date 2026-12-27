"use client";

import Image from "next/image";
import { HeartHandshake } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { DonationCheckout } from "./donation-checkout";

export function About() {
  const { t } = useLanguage();
  return <div className="home-project">
    <section id="about" className="home-project-about" aria-labelledby="home-about-title" data-home-route-bypass>
      <div>
        <h2 id="home-about-title">{t.about.title}</h2>
        <ul className="home-project-values">{["noad", "Languageimg"].map((logo, i) => <li key={logo}>
          <Image src={`/img/${logo}-hei.svg`} alt="" width={24} height={24} />{t.donate.advantages[i]}
        </li>)}</ul>
      </div>
      <div className="home-project-story"><p>{t.about.content}</p><p>{t.about.license}</p></div>
    </section>

    <section id="support" className="home-project-support" aria-labelledby="home-support-title" data-home-route-loop="support">
      <div className="home-support-intro">
        <HeartHandshake size={32} strokeWidth={1.5} aria-hidden="true" />
        <h2 id="home-support-title">{t.donate.title}</h2>
        <p>{t.donate.description}</p><p>{t.donate.poweredBy}</p>
      </div>
      <DonationCheckout />
    </section>
  </div>;
}

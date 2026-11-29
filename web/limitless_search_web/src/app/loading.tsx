"use client";

import { usePathname } from "next/navigation";
import { useLanguage } from "@/lib/i18n";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { ReaderSpinner } from "@/components/manga/shared";

export default function Loading() {
  const { t } = useLanguage(), path = usePathname();
  if (path?.includes("/read/")) return <ReaderSpinner centered />;
  if (path === "/") return <div className="home-route-skeleton" role="status" aria-busy="true" aria-label={t.search.loading}>
    <header aria-hidden="true"><i /><i /></header>
    <div className="home-hero" aria-hidden="true"><div className="home-hero-content">
      <div className="home-hero-heading"><i className="home-hero-title" /><i className="home-hero-intro" /></div>
      <i className="home-hero-search" />
    </div></div>
    <div className="home-showcase" aria-hidden="true">{[0, 1, 2].map(i => <article key={i} className={i === 0 ? "home-cloud-feature" : undefined}><i /><i /></article>)}</div>
  </div>;
  return <main className="route-skeleton"><ContentSkeleton shape="detail" label={t.search.loading} /></main>;
}

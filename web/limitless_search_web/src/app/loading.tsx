"use client";

import { usePathname } from "next/navigation";
import { useLanguage } from "@/lib/i18n";
import "@/components/home-showcase.css";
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
    <div className="home-experience" aria-hidden="true">
      <div className="home-section-heading"><i /></div>
      <div className="home-feature-grid"><div className="home-feature-card">
        <i className="home-art" /><div className="home-card-content"><div className="home-card-copy"><i /><i /></div><div className="home-card-meta" /></div>
      </div></div>
    </div>
  </div>;
  return <main className="route-skeleton"><ContentSkeleton shape="detail" label={t.search.loading} /></main>;
}

import { Suspense } from "react";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { parseMangaRoute } from "@/lib/manga/routes";
import { MangaDetailPage } from "./detail-page";
import { redirect } from "next/navigation";
import { mangaHomeHref } from "@/lib/home-search";
import { MangaReaderPage } from "./reader/reader-page";
import { MangaLoading, ReaderSpinner } from "./shared";
import { MangaBookshelfPage } from "./bookshelf-page";

export function MangaPages({ base, segments }: { base: string; segments: string[]; showRankings: boolean }) {
  if (!segments.length) redirect(mangaHomeHref());
  const route = parseMangaRoute(segments);
  const reader = route?.kind === "reader";
  return <>{!reader && <Navbar />}<main className={`manga-shell${reader ? " manga-reader-shell" : route?.kind === "detail" ? " manga-detail-shell" : ""}`}><Suspense fallback={reader ? <ReaderSpinner centered /> : <MangaLoading shape="detail" />}>{route?.kind === "bookshelf" ? <MangaBookshelfPage base={base} /> : route?.kind === "reader" ? <MangaReaderPage key={JSON.stringify(route.identity)} base={base} identity={route.identity} /> : <MangaDetailPage key={JSON.stringify(route?.identity)} base={base} identity={route?.identity ?? null} />}</Suspense></main>{!reader && <Footer />}</>;
}

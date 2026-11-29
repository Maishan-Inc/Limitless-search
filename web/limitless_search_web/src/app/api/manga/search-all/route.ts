import { createMangaFullSearchGateway } from "@/lib/manga/search-all-server";
import { mangaServerSourcePermission } from "@/lib/manga-settings-server";
import { recordMangaSearch } from "@/lib/manga-search-logs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = createMangaFullSearchGateway({ permission: mangaServerSourcePermission, record: recordMangaSearch, siteOrigin: () => process.env.MANGA_SITE_ORIGIN });

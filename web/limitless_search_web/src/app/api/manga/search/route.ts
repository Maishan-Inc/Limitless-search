import { withSearchCaptcha } from "@/lib/search-captcha";
import { createRestrictedMangaSearchGateway } from "@/lib/manga/restricted-search-server";
import { mangaServerSourcePermission } from "@/lib/manga-settings-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = withSearchCaptcha(createRestrictedMangaSearchGateway({ permission: mangaServerSourcePermission, siteOrigin: () => process.env.MANGA_SITE_ORIGIN }));

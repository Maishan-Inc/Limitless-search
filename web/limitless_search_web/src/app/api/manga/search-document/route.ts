import { withSearchCaptcha } from "@/lib/search-captcha";
import { createMangaNodeGateway } from '@/lib/manga/node-server';
import { mangaServerSourcePermission } from "@/lib/manga-settings-server";

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const POST = withSearchCaptcha(createMangaNodeGateway(undefined, undefined, "search-document", mangaServerSourcePermission));

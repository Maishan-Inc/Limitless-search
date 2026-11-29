import { createMangaNodeGateway } from "@/lib/manga/node-server";
import { mangaServerSourcePermission } from "@/lib/manga-settings-server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = createMangaNodeGateway(
  undefined,
  undefined,
  "source-document",
  mangaServerSourcePermission,
);

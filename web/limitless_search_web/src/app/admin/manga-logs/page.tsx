import { renderAdminPath } from "@/lib/admin-pages";
import { getAdminMetadata } from "@/lib/admin-metadata";
export const generateMetadata = () => getAdminMetadata("manga-logs");
export default async function AdminMangaLogsPage() { return renderAdminPath("/admin", ["manga-logs"]); }

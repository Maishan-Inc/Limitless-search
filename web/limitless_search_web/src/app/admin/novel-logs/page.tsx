import { renderAdminPath } from "@/lib/admin-pages";
import { getAdminMetadata } from "@/lib/admin-metadata";

export const generateMetadata = () => getAdminMetadata("novel-logs");
export default async function AdminNovelLogsPage() { return renderAdminPath("/admin", ["novel-logs"]); }

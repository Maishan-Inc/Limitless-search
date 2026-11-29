import { renderAdminPath } from "@/lib/admin-pages";
import { getAdminMetadata } from "@/lib/admin-metadata";

export const generateMetadata = () => getAdminMetadata("dashboard");

export default async function AdminPage() {
  return renderAdminPath("/admin", ["dashboard"]);
}

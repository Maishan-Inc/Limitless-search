import { renderAdminPath } from "@/lib/admin-pages";
import { getAdminMetadata } from "@/lib/admin-metadata";

export const generateMetadata = () => getAdminMetadata("rankings");

export default async function AdminPage() {
  return renderAdminPath("/admin", ["rankings"]);
}

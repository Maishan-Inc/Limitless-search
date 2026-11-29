import { renderAdminPath } from "@/lib/admin-pages";
import { getAdminMetadata } from "@/lib/admin-metadata";

export const generateMetadata = () => getAdminMetadata("oauth");
export default async function AdminOAuthPage() {
  return renderAdminPath("/admin", ["oauth"]);
}

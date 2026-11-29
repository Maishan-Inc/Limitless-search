import { renderAdminPath } from "@/lib/admin-pages";
import { getAdminMetadata } from "@/lib/admin-metadata";

export const generateMetadata = () => getAdminMetadata("users");
export default async function AdminUsersPage() {
  return renderAdminPath("/admin", ["users"]);
}

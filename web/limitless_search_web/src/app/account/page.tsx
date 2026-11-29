import { redirect } from "next/navigation";
import { MemberAccount } from "@/components/member/member-account";
import { currentSiteUser } from "@/lib/member-service";
export const dynamic = "force-dynamic";
export const metadata = { title: "我的账户 · Limitless Search", robots: { index: false, follow: false } };
export default async function AccountPage() {
  const user = await currentSiteUser();
  if (!user) redirect("/login");
  return <MemberAccount user={user} />;
}

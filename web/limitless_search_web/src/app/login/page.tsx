import { redirect } from "next/navigation";
import { MemberLogin } from "@/components/member/member-login";
import { currentSiteUser } from "@/lib/member-service";
import { getOAuthSettings } from "@/lib/oauth-settings";
import { safeReturnTo } from "@/lib/oauth-oidc";
export const dynamic = "force-dynamic";
export const metadata = { title: "登录 · Limitless Search", robots: { index: false, follow: false } };
export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const returnTo = safeReturnTo(params.returnTo);
  const settings = await getOAuthSettings();
  if (!params.error && await currentSiteUser()) redirect(returnTo);
  return <MemberLogin enabled={settings.enabled} providerName={settings.providerName} returnTo={returnTo} error={typeof params.error === "string" ? params.error : undefined} />;
}

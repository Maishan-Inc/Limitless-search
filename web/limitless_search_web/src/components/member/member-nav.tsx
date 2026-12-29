"use client";
import { fetchSiteApi } from "@/lib/site-api";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { UserRound } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { memberCopy } from "@/lib/member-i18n";
import type { SiteUser } from "@/lib/member-types";

export function MemberNav() {
  const { language } = useLanguage(), copy = memberCopy(language), pathname = usePathname();
  const [user, setUser] = useState<SiteUser | null>();
  useEffect(() => {
    const controller = new AbortController();
    fetchSiteApi("/api/auth/session", { signal: controller.signal }).then(r => r.json()).then(data => { if (!controller.signal.aborted) setUser(data.user || null); }).catch(() => { if (!controller.signal.aborted) setUser(null); });
    return () => controller.abort();
  }, [pathname]);
  if (user === undefined) return <span className="account-skeleton" aria-hidden="true" />;
  const name = user?.displayName || user?.nickname || user?.username || copy.account;
  return <Link href={user ? `/account?lang=${language}` : `/login?${new URLSearchParams({ returnTo: pathname, lang: language })}`} onClick={event => { if (!user && pathname === "/login") event.preventDefault(); }} aria-current={!user && pathname === "/login" ? "page" : undefined} className="site-header-account-link" title={user ? name : copy.login}>{user && <UserRound size={14} aria-hidden="true" />}<span>{user ? name : copy.login}</span></Link>;
}

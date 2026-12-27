import { COMMUNITY_LINKS } from "@/lib/site-links";

export function SiteCopyright() {
  const year = new Date().getFullYear();
  return <>
    <p className="site-footer-powered">Powered by <a href={COMMUNITY_LINKS.cms}>MXAnime CMS</a> © {year} Maishan Inc.</p>
    <p className="site-footer-rights">© {year} Freeanime.org All rights reserved.</p>
  </>;
}

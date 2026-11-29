import { PROJECT_REPOSITORY } from "@/lib/site-links";

export function SiteCopyright() {
  const year = new Date().getFullYear();
  return <>
    <p className="site-footer-powered">Powered by <a href={PROJECT_REPOSITORY}>Limitless Search</a> © 2026 Maishan Inc.</p>
    <p className="site-footer-rights">© {year} Freeanime.org All rights reserved</p>
  </>;
}

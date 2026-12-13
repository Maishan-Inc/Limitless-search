/** The shared wordmark follows the homepage footer's canonical branding. */
export function SiteLogo({ className = "" }: { className?: string }) {
  return (
    <span className={`site-logo ${className}`} role="img" aria-label="FREEANIME.ORG">
      <span aria-hidden="true">FREE</span>
      <span aria-hidden="true" className="site-logo-highlight">ANIME</span>
      <span aria-hidden="true">.ORG</span>
    </span>
  );
}

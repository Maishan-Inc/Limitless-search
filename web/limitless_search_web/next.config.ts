import type { NextConfig } from "next";

const dynamicApiHeaders = [
  { key: "Cache-Control", value: "private, no-store" },
  { key: "CDN-Cache-Control", value: "no-store" },
  { key: "Cloudflare-CDN-Cache-Control", value: "no-store" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // Leave scripts and embedded verification widgets available to the configured providers.
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        source: "/api/:section(admin|auth|install|manga|search|client-info|ai-suggest|rankings)/:path*",
        headers: dynamicApiHeaders,
      },
      {
        // The public novel font route retains its explicit cache lifetime.
        source: "/api/novels/:operation(config|search|book|chapter)",
        headers: dynamicApiHeaders,
      },
    ];
  },
};

export default nextConfig;

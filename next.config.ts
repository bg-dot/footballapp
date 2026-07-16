import type { NextConfig } from "next";

// Baseline security headers applied to every response. These are the
// broadly-safe, non-breaking headers (no Content-Security-Policy yet — a
// strict CSP needs per-route auditing of inline styles, the hero <video>,
// Supabase XHR/websocket origins and the image proxy, so it's tracked as a
// follow-up rather than shipped blind and breaking the app).
const securityHeaders = [
  // Force HTTPS for two years, including subdomains. Safe: the app is
  // HTTPS-only in production (Vercel/Supabase).
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  // Stop browsers from MIME-sniffing a response away from its declared type.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Clickjacking protection — the app is never meant to be embedded.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Drop access to powerful APIs the app doesn't use.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
];

const publicPageCacheHeaders = [
  { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
  {
    key: "Vercel-CDN-Cache-Control",
    value: "public, max-age=300, stale-while-revalidate=3600",
  },
];

const PUBLIC_CACHE_PATHS = [
  "/",
  "/tr",
  "/about",
  "/tr/about",
  "/leagues",
  "/tr/leagues",
  "/privacy",
  "/tr/privacy",
  "/terms",
  "/tr/terms",
  "/world-cup",
  "/tr/world-cup",
];

const nextConfig: NextConfig = {
  // Don't advertise the framework/version in the X-Powered-By header.
  poweredByHeader: false,
  images: {
    // Mirrors the ALLOWED_HOST_SUFFIXES allowlist in app/api/img/route.ts —
    // the same CDNs we already trust to fetch logos/photos from.
    remotePatterns: [
      { protocol: "https", hostname: "api-sports.io" },
      { protocol: "https", hostname: "**.api-sports.io" },
      { protocol: "https", hostname: "football-data.org" },
      { protocol: "https", hostname: "**.football-data.org" },
      { protocol: "https", hostname: "supabase.co" },
      { protocol: "https", hostname: "**.supabase.co" },
      { protocol: "https", hostname: "supabase.in" },
      { protocol: "https", hostname: "**.supabase.in" },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      ...PUBLIC_CACHE_PATHS.map((source) => ({
        source,
        headers: publicPageCacheHeaders,
      })),
    ];
  },
};

export default nextConfig;

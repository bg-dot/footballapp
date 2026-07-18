import type { NextConfig } from "next";

// Report-only CSP (docs/product-review-roadmap.md P1 1.5). Deliberately
// permissive on script-src/style-src for now: Next.js's own hydration
// payload uses inline <script> tags without a nonce, and this codebase
// renders styling almost entirely via the React `style` attribute (500+
// occurrences) rather than CSS classes — dropping 'unsafe-inline' from
// either would break the app outright, not just report violations. Tighten
// those two once inline styles are migrated to classes / a nonce is wired
// through middleware (tracked as a P3 follow-up); everything else here is
// already as strict as the app allows.
const supabaseOrigin = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
const supabaseWsOrigin = supabaseOrigin.replace(/^https:/, "wss:");

// Same hosts as `images.remotePatterns` below (team/player logos, match
// photos and avatars are rendered from these origins directly, not proxied
// through /api/img) plus the YouTube thumbnail for the hero video.
const IMG_SRC_HOSTS = [
  "https://api-sports.io",
  "https://*.api-sports.io",
  "https://football-data.org",
  "https://*.football-data.org",
  "https://supabase.co",
  "https://*.supabase.co",
  "https://supabase.in",
  "https://*.supabase.in",
  "https://i.ytimg.com",
];

const cspDirectives = [
  `default-src 'self'`,
  `script-src 'self' 'unsafe-inline'`,
  `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`,
  `img-src 'self' data: ${IMG_SRC_HOSTS.join(" ")}`,
  `font-src 'self' https://fonts.gstatic.com data:`,
  `connect-src 'self'${supabaseOrigin ? ` ${supabaseOrigin} ${supabaseWsOrigin}` : ""}`,
  // The click-to-play match highlight embed (components/MatchHeroVideo.tsx).
  `frame-src https://www.youtube-nocookie.com`,
  `media-src 'self'`,
  `object-src 'none'`,
  `base-uri 'self'`,
  `form-action 'self'`,
  `frame-ancestors 'none'`,
  `report-uri /api/csp-report`,
].join("; ");

// Baseline security headers applied to every response.
const securityHeaders = [
  { key: "Content-Security-Policy-Report-Only", value: cspDirectives },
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

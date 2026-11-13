import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// Content-Security-Policy. Origins reflect what the app actually loads:
//  - Supabase (REST/auth/storage/realtime): https + wss *.supabase.co
//  - Maptiler tiles/styles/fonts: api.maptiler.com / *.maptiler.com
//  - ESRI reference layer (imagery tiles are same-origin via /api/map proxy)
//  - Cloudflare Turnstile (script + iframe)
//  - Google Fonts on /book (stylesheet + font files)
//  - MapLibre web workers (blob:)  ·  Supabase signed-PDF iframes / video
// 'unsafe-inline' is required for Next's inline hydration scripts and the app's
// many inline style attributes (no nonce pipeline). CSP is enforced in production
// only so local dev (HMR/eval) keeps working.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  // router.project-osrm.org: landmark driving routes (LandmarkRoute.tsx)
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.maptiler.com https://*.maptiler.com https://*.arcgisonline.com https://challenges.cloudflare.com https://router.project-osrm.org",
  "frame-src 'self' https://*.supabase.co https://challenges.cloudflare.com",
  "media-src 'self' blob: data: https://*.supabase.co",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "upgrade-insecure-requests",
].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), browsing-topics=()" },
  // HSTS + CSP only in production (HSTS on http://localhost is undesirable; a
  // strict CSP without 'unsafe-eval' breaks the dev HMR runtime).
  ...(isProd
    ? [
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        { key: "Content-Security-Policy", value: csp },
      ]
    : []),
];

const nextConfig: NextConfig = {
  // Hide the Next.js dev indicator/devtools button (bottom-left in development)
  devIndicators: false,
  // Next 16.4+ writes an AGENTS.md into the app on every `next dev`. Agent guidance for this
  // repo lives in the root CLAUDE.md, so don't generate a second, unmanaged file.
  agentRules: false,
  // Dev only: tenant and admin hosts are subdomains of localhost ({slug}.localhost,
  // {slug}.admin.localhost). Without this, `next dev` blocks their /_next resources
  // and the page never becomes interactive.
  allowedDevOrigins: ['localhost', '127.0.0.1', '*.localhost', '*.*.localhost'],
  compiler: {
    // Strip console.log from production bundles; keep error/warn for diagnostics
    removeConsole: process.env.NODE_ENV === "production" ? { exclude: ["error", "warn"] } : false,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "etwzcmtqprtoczxdkxga.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
    // AVIF first (30-50% smaller than JPEG), WebP fallback. Long optimizer TTL
    // is safe: fixed-path uploads are cache-busted with ?v= (see CLAUDE.md), so
    // a replaced image is a NEW optimizer key — stale entries are never served.
    formats: ["image/avif", "image/webp"],
    qualities: [70, 75],
    minimumCacheTTL: 2678400, // 31 days
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      // robots/manifest resolve the tenant from the Host header, so they render
      // per-request — but their output changes ~never. Cache at the CDN per
      // host so browsers fetching the manifest on every page view don't invoke
      // a serverless function each time (Hobby cold starts).
      {
        source: "/(robots.txt|manifest.webmanifest)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400" },
        ],
      },
    ];
  },
};

export default nextConfig;

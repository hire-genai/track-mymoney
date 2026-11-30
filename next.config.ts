import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    agentUpgrade: "security",
  },
  // unpdf bundles a serverless pdfjs-dist build. Mark it external so Next doesn't
  // try to re-bundle it and so Node resolves it from node_modules at runtime.
  serverExternalPackages: ["unpdf", "exceljs", "stripe", "sharp", "opencv-wasm"],
  async headers() {
    // Applied globally. Baseline defences against clickjacking, MIME sniffing,
    // mixed content, aggressive referrer leaks, and over-permissive browser
    // APIs. CSP is intentionally omitted here — Next.js 16 ships inline style
    // and runtime scripts that need a nonce-aware CSP, which is a separate
    // workstream. Tracked in AUDIT.md.
    const securityHeaders = [
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      { key: "X-DNS-Prefetch-Control", value: "off" },
    ];
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        // The service worker must never be cached by the browser — every page
        // load must fetch the newest version so updates deploy cleanly.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          { key: "Cache-Control", value: "public, max-age=3600" },
          { key: "Content-Type", value: "application/manifest+json; charset=utf-8" },
        ],
      },
    ];
  },
};

export default nextConfig;

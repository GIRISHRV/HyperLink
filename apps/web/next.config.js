import withBundleAnalyzerInit from "@next/bundle-analyzer";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");
import path from "path";

const withBundleAnalyzer = withBundleAnalyzerInit({
  enabled: process.env.ANALYZE === "true",
});

// Build peer server origin for CSP connect-src from env vars
const peerHost = process.env.NEXT_PUBLIC_PEER_SERVER_HOST || "localhost";
const peerPort = process.env.NEXT_PUBLIC_PEER_SERVER_PORT || "9000";
const isLocalPeer = peerHost === "localhost" || peerHost === "127.0.0.1";
const peerConnectSrc = isLocalPeer
  ? `http://${peerHost}:${peerPort} ws://${peerHost}:${peerPort}`
  : `https://${peerHost} wss://${peerHost}`;

import packageJson from "./package.json" with { type: "json" };

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Fix workspace root warning
  outputFileTracingRoot: path.join(process.cwd(), "../../"),

  // Prevent the Next.js dev indicator bubble from masking bottom-left UI
  // in short viewport screenshots and local QA sessions.
  devIndicators: false,

  env: {
    NEXT_PUBLIC_APP_VERSION: packageJson.version,
  },
  reactStrictMode: true,
  webpack: (config) => {
    // WebRTC peer connections require these polyfills
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      net: false,
      tls: false,
    };

    // Silence PackFileCacheStrategy big string warnings during build
    config.infrastructureLogging = {
      ...config.infrastructureLogging,
      level: "error",
    };

    return config;
  },
  async rewrites() {
    return [
      {
        source: "/monitoring",
        destination: "https://o4510865897619456.ingest.de.sentry.io/api/4510865899716688/envelope/",
      },
    ];
  },
  // SEC-006: Security headers — CSP, framing protection, MIME sniffing prevention
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=()" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              // SEC-008: Removed 'unsafe-eval' — eliminates eval()/new Function() XSS attack vector.
              // 'unsafe-inline' kept temporarily (required by Next.js App Router inline scripts).
              // TODO: migrate to nonce-based CSP when Next.js natively supports it in App Router.
              // Allow 'unsafe-eval' in development for Next.js hot reloading
              `script-src 'self' 'unsafe-inline' ${process.env.NODE_ENV === "development" ? "'unsafe-eval'" : ""} https://va.vercel-scripts.com`,
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "font-src 'self' https://fonts.gstatic.com",
              "img-src 'self' data: blob:",
              "media-src 'self' blob:",
              `connect-src 'self' ${peerConnectSrc} https://*.supabase.co wss://*.supabase.co https://*.sentry.io https://va.vercel-scripts.com https://fonts.googleapis.com https://fonts.gstatic.com`,
              "worker-src 'self' blob:",
              "frame-src 'none'",
              "object-src 'none'",
              "base-uri 'self'",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

import { withSentryConfig } from "@sentry/nextjs";

export default withSentryConfig(
  withNextIntl(withBundleAnalyzer(nextConfig)), // closes withNextIntl
  {
    // For all available options, see:
    // https://github.com/getsentry/sentry-webpack-plugin#options

    // Suppresses source map uploading logs during bundling
    silent: true,
    org: process.env.SENTRY_ORG || "hyperlink-p2p",
    project: process.env.SENTRY_PROJECT || "web-app",
  },
  {
    // For all available options, see:
    // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/#use-hidden-source-map-for-client-side-queries

    // Upload a larger set of source maps for prettier stack traces (increases build time)
    widenClientFileUpload: true,

    // Transpiles SDK to be compatible with IE11 (increases bundle size)
    // FINDING-044: Removed transpileClientSDK: true

    // Routes browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers (increases server load)
    tunnelRoute: "/monitoring",

    // Hides source maps from generated client bundles
    hideSourceMaps: true,

    // Automatically tree-shake Sentry logger statements to reduce bundle size
    disableLogger: true,

    // Enables automatic instrumentation of Vercel Cron Monitors.
    // See the following for more information:
    // https://docs.sentry.io/product/crons/
    // https://vercel.com/docs/cron-jobs
    automaticVercelMonitors: true,
  }
);

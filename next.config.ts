import type { NextConfig } from "next";

// Content-Security-Policy. Everything the site loads from outside itself is listed here, so an injected script or a rogue embed
// cannot call home. Next.js needs inline scripts and Tailwind needs inline styles, so those two stay allowed ('unsafe-inline');
// every other source is an explicit allow-list, and objects, base tags, foreign forms and foreign framing are blocked outright.
// To allow a new service, add its origin to the matching directive below and redeploy.
const supabaseOrigin = (() => {
  try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '').origin } catch { return '' }
})()
const supabaseWs = supabaseOrigin.replace(/^http/, 'ws')
const isDev = process.env.NODE_ENV !== 'production'

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://images.unsplash.com https://res.cloudinary.com ${supabaseOrigin || 'https://*.supabase.co'}`,
  "font-src 'self' data:",
  `connect-src 'self' ${supabaseOrigin || 'https://*.supabase.co'} ${supabaseWs || 'wss://*.supabase.co'} https://challenges.cloudflare.com https://open.er-api.com${isDev ? ' ws: http:' : ''}`,
  "frame-src https://challenges.cloudflare.com https://www.google.com https://maps.google.com",
  "media-src 'self' blob: https://res.cloudinary.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ')

// Response headers sent on every page.
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Stops other sites from showing this site inside a frame (clickjacking), the admin pages above all.
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Content-Security-Policy', value: csp },
  { key: 'Permissions-Policy', value: 'microphone=(), payment=(), usb=(), geolocation=(self), camera=(self)' },
]

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // The service worker must always be re-checked so a fix reaches phones quickly.
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }, { key: 'Service-Worker-Allowed', value: '/' }] },
    ]
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // ADD THIS BLOCK TO ALLOW UNSPLASH IMAGES
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
    ],
  },
};

export default nextConfig;
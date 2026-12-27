import { NextResponse, type NextRequest } from 'next/server'

// Tour operator switch. See lib/features.ts. Off by default: the Company has told its bank that it carries on no tour operator
// activity until the Tourism Authority issues a Tourism Enterprise Licence, so the live site and APIs must match that statement.
const ENABLED = process.env.NEXT_PUBLIC_TOUR_OPERATOR_ENABLED === 'true'

// Public pages that exist only for tour operator activity.
const BLOCKED_PAGES = ['/destinations', '/experiences', '/bespoke', '/journeys', '/portal', '/partners', '/reviews', '/driver', '/careers', '/offer']

// Public pages that show different (retail) content while the switch is off.
const REWRITES: Record<string, string> = {
  '/': '/shop',
  '/about': '/shop/about',
  '/contact': '/shop/contact',
  '/policies/terms': '/shop/terms',
  '/policies/legal': '/shop/terms',
  '/policies/privacy': '/shop/privacy',
}

// API routes that belong to tour operator activity. Admin, finance and session routes are not listed and keep working.
const BLOCKED_API = [
  'accept-quote', 'apply', 'calculate-departure', 'concierge-request', 'confirm-payment', 'dispatch', 'driver', 'enquiry',
  'partner', 'partner-apply', 'partners', 'pay-balance', 'portal', 'process-counter-offer', 'quote', 'requests',
  'review-submit', 'scan-voucher', 'send-amendment', 'send-driver-email', 'send-invite', 'send-quote', 'send-update',
  'supplier-booking', 'track-flight', 'weather',
]

const under = (path: string, base: string) => path === base || path.startsWith(base + '/')

export function proxy(request: NextRequest) {
  if (ENABLED) return NextResponse.next()
  const { pathname } = request.nextUrl

  if (pathname.startsWith('/api/')) {
    // Scheduled jobs (reminders, flight watch) must not look like failures while there is nothing to do.
    if (under(pathname, '/api/cron')) return NextResponse.json({ skipped: true, reason: 'Tour operator activities are switched off' })
    if (BLOCKED_API.some((name) => under(pathname, `/api/${name}`))) {
      return NextResponse.json({ error: 'This service is not available.' }, { status: 403 })
    }
    return NextResponse.next()
  }

  const rewrite = REWRITES[pathname]
  if (rewrite) return NextResponse.rewrite(new URL(rewrite, request.url))

  if (BLOCKED_PAGES.some((base) => under(pathname, base))) {
    return NextResponse.rewrite(new URL('/page-not-available', request.url)) // no such route: renders the standard 404 page
  }
  return NextResponse.next()
}

export const config = {
  matcher: [
    '/', '/about', '/contact', '/policies/:path*',
    '/destinations/:path*', '/experiences/:path*', '/bespoke/:path*', '/journeys/:path*', '/portal/:path*',
    '/partners/:path*', '/reviews/:path*', '/driver/:path*', '/careers', '/offer/:path*',
    '/api/:path*',
  ],
}

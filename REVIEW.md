# Peace and Afrova: code review and Phase 1 fixes

Verified: `tsc` clean and a full `next build` (Next 16.4.5, Cache Components on) generates all 80 pages.
Not verified: anything against your live Supabase, Resend or WhatsApp accounts.

## Deploy order
1. Vercel env vars: `ADMIN_EMAILS` (comma separated admin emails, required, fails closed), `SUPABASE_SERVICE_ROLE_KEY`
   (already used), `CRON_SECRET` (already used), optional `NEXT_PUBLIC_SITE_URL`, `ADMIN_WHATSAPP_NUMBER`.
2. Run `supabase/security-hardening.sql` Sections 0 and 1 (Section 3 comes later, see Phase 2) (put your admin email in Section 0).
3. Deploy the code. Log in at /admin/login, open Finance, Dispatch, Bookings.
4. Run Section 2. Leave Section 3 for Phase 2.
5. Existing drivers' old links (`/driver/job/<row id>`) stop working. Copy fresh links from the Dispatch Board.

## What was wrong and what changed
| # | Problem | Fix |
|---|---|---|
| 1 | Almost no API route checked who was calling. Anyone could read /api/finance (service role), list partners, approve partners, mark a trip Paid (/api/pay-balance), set any quote total (/api/process-counter-offer), send email from your domain, burn your AeroDataBox quota. | `lib/auth-admin.ts`: server-side admin check on every admin route. Clients are Supabase users too, so the allow-list (`ADMIN_EMAILS`) is what counts. Admin pages call `adminFetch`. |
| 2 | Login set a cookie `admin_session=true` that nothing reads and anyone can forge. | Removed. Login now verifies admin status server-side; the admin layout checks it on every page and no longer shows the sidebar on the login screen. |
| 3 | accept-quote trusted the browser's `totalAmount` and used a 50% deposit; the site, legal pages and quote builder say 30%. | Total comes from the database. One constant, `DEPOSIT_RATE = 0.30`, in `lib/pricing.ts`. Check `admin/quote/[id]/page.tsx` still prints "50% deposit" in its terms text and change it. |
| 4 | Counter-offers had no limit and no state check. | Must be Pending, positive, not above the quote, and not below 80% (`MAX_COUNTER_DISCOUNT`). |
| 5 | Service guarantee never fired on Vercel: it compared Mauritius pickup times with UTC server time. The QR scan path bypassed it, credit overwrote instead of adding, and anyone with a job id could call it. | `lib/service-guarantee.ts` uses Mauritius time and the job's travel date, applies once per job, adds to the credit. Scanning a voucher now only records that the passenger showed it. |
| 6 | Driver link was the raw row id; the dashboard trusted a forgeable `driver_session=<name>` cookie; the job page wrote to the database directly with the public key. | Per-job random `access_token`, read and write through `/api/driver/*`. Statuses only move forward. |
| 7 | Abandoned-quote cron emailed every internal Draft (including auto-estimates the client never received) every day, forever. Balance cron also emailed unpaid-deposit bookings and could repeat. | Only quotes marked Sent by send-quote, once each. Only Partially Paid bookings, once each, using Mauritius dates. |
| 8 | Booking and quote refs had 9,000 possibilities and open the client portal, which reads PII with the public key. | `lib/refs.ts`: 8 random characters. Old refs stay guessable until Phase 2. |
| 9 | Finance mixed assumptions: fixed 30% for Partially Paid, ignored service credit, chart always empty. | Uses `DEPOSIT_RATE`, nets the credit, builds the monthly chart. |
| 10 | Emails inserted raw user text into HTML. Public forms accepted any field (partner-apply spread the whole body into the insert). CV upload accepted any file type into a public bucket. | `esc()` on email templates, field whitelist, size and type checks. |
| 11 | `after()` was not used: un-awaited fetches after the response can be killed on Vercel, so driver and client emails could silently never send. A localhost fallback URL also made them fail. | supplier-booking uses `after()` and the request's own origin. |
| 12 | Build blockers behind the dispatch error: render-time `new Date()` in two quote pages, `usePathname`/`useParams` outside Suspense (admin layout, driver job, journeys), /api/weather swallowing the prerender signal. | All fixed; the build passes. |

## Phase 2 (done): portal, driver and partner access
Verified with `tsc` and a full `next build` (88 pages). Not tested against live data.
- **Client portal reads and writes now go through `/api/portal/*`** (me, quote, itinerary, hub, welcome, intake, branding, concierge-accept).
  Quote and itinerary pages use the reference as the key; dashboard, hub and welcome require a signed-in customer who owns the quote.
- **The itinerary no longer sends net rates or margins.** It used to load `quotation_items(*)` and `supplier_bookings(*)` into the
  client's browser, including `supplier_cost` and every driver's access token. It now returns only description fields, and driver
  contact details are withheld until 10 days before arrival on the server, not just hidden in the UI.
- **Account takeover closed.** Registration used to run `update customers set auth_id = me where email = X` from the browser, so anyone
  could register a client's email and claim their trips. Linking now happens on the server and only for a verified email.
  **Turn on "Confirm email" in Supabase (Authentication, Providers, Email) or this protection does nothing.**
- Logo uploads go through the server (PNG, JPG or WebP, 2 MB, random file names).
- `/driver` and `/driver/dashboard` are retired and show a "use your job link" notice.
- `supabase/security-hardening.sql` Section 3 enables RLS on every core table with an admin-only policy, public read for services and
  approved reviews, and email-matched read policies for the partner portal.

### Phase 2 deploy order
1. Supabase: turn on "Confirm email".
2. Deploy this code and test: register a new client, open a quote link, the itinerary, the hub, upload a logo, as a driver open a job link.
3. Only then run Section 3. If a page breaks afterwards, a direct browser query was missed; tell me which page.
4. Check the `(?)` column names in the partner policies against your schema before running them.

### Still open
- Quote references created before this change are 4 digits and still guessable. For quotes still open, create them again or give them
  new references; paid trips matter most because the itinerary shows hotel and flight details.
- Make the `cvs` bucket private and serve signed URLs to admin.
- Dispatch downloads every `supplier_bookings` row and filters in the browser; filter in the query.
- `quotations` has both `status` and `quote_status`; keep one.
- Vercel cron `0 8 * * *` is 08:00 UTC, which is 12:00 in Mauritius.
- Payments are still recorded by hand; a gateway webhook should replace confirm-payment and pay-balance.
- The late-pickup credit is a flat Rs 500; decide whether it should scale with the booking.

## Phase 3 (done): rate limiting, bot check, automatic flight watch
Verified with `tsc` and a full `next build` (89 pages). Not tested against AeroDataBox, WhatsApp or live data.

**Run `supabase/security-hardening.sql` Section 4 BEFORE deploying this code** (new table, function and columns).

- **Rate limiting** in Postgres (no extra service): enquiry 5/hour, reviews 3/hour, partner and careers applications 3/hour,
  concierge and amendment requests 10/hour, accept-quote 20/hour, per IP. Wrong portal references are counted separately
  (15 misses per hour per IP, then blocked), which makes guessing old 4-digit references impractical. Fails open if the database call fails.
- **Cloudflare Turnstile** (free) is optional. Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in Vercel to enable it on
  the enquiry, review and partner forms; with no keys the check is skipped. It is invisible unless a visitor looks suspicious.
- **Flight watch (the live re-planning engine)**: `lib/flight-watch.ts` and `/api/cron/flight-watch`.
  Every 30 minutes it looks only at arrivals today or tomorrow, only inside the window 8 hours before to 4 hours after the scheduled landing,
  stops once the flight has landed, and costs about 10 to 16 API calls per arriving flight. For each arrival it measures the delay against the
  ORIGINAL schedule, moves the arrival pickup by that delay (rounded to 5 minutes), messages the driver (WhatsApp and email independently, with the
  job link), emails the client when the delay is 30 minutes or more, alerts you if the flight is cancelled or diverted, and logs every decision in `flight_events`.
  The old tracker only compared against the previous check, so a delay that grew in 20-minute steps never triggered, and it used the server's clock
  and today's date for the pickup time.
- **Scheduler**: Vercel Hobby crons run once a day, so `.github/workflows/flight-watch.yml` calls the endpoint every 30 minutes for free.
  Add repository secrets `SITE_URL` and `CRON_SECRET`. GitHub may delay scheduled runs by several minutes and pauses them on a public repository
  after 60 days without activity. The Check Flight button on the bookings page still works for a manual check.
- **Driver scorecard fixed**: it counted `delay_minutes`, which is the FLIGHT delay, as the driver being late, so a delayed plane marked your driver down.
  It now uses a new `driver_minutes_late` (set when the driver presses Picked Up). Earlier history will show no late jobs.

New environment variables: `ADMIN_ALERT_EMAIL` (optional), `ADMIN_WHATSAPP_NUMBER` (optional), `TURNSTILE_*` (optional), plus the
existing `AERODATABOX_API_KEY`.

Known limits to decide on:
- **WhatsApp**: Meta only delivers free-text messages to people who messaged you in the last 24 hours. Delay alerts to drivers and to you need
  approved message templates, so until those exist rely on the email path. Tell me your template names and I will switch it over.
- Only the arrival transfer is moved (a job whose description contains "arriv", or the only job on the booking). Departure pickups still use the manual Calculate Departure button.
- Flights that land early are not pulled forward; delays never go below zero.
- A pickup pushed past midnight keeps its time-of-day and is flagged "(next day)" in the message; the dispatch board still lists it under the original date.
- Check that `enquiries.estimated_arrival` and `actual_arrival` are timestamp columns (query in Section 4).

## Phase 4 (done): the partner request, quotation and accept loop
`/api/requests/accept-quote` did not exist, and the partner's "Submit Quotation" button did nothing, so the whole loop was dead.
Verified with `tsc` and a full `next build` (92 pages). Not tested against your live schema.

**Run `supabase/security-hardening.sql` Section 5 BEFORE deploying.** It first checks that the columns the code relies on exist and stops
with a readable message listing what is missing and what the real columns are, so a schema mismatch fails loudly, not silently.

The flow now:
1. **Admin > Requests > Partner Requests.** Tick one partner, or several. With several it becomes a competitive request (`rfq_group`).
   Optionally attach it to a confirmed client trip: the date is filled in and the accepted job later shows the client's flights and hotel on dispatch.
   Each partner is emailed (and WhatsApped when configured) a link to their portal. Each partner shows their real on-time rate from past jobs.
2. **Partner portal > Requests.** Submit Quotation now works: net price, currency, inclusions, optional validity. A partner can revise until accepted.
   Admin is alerted by email or WhatsApp.
3. **Admin accepts a quote.** One database transaction (`accept_partner_quote`) creates the job on the Dispatch Board, marks the quote accepted,
   declines the other quotes, and closes the competing requests. A second click returns the same job. The winner is told; the others get a polite "not selected".
   The page only sends two ids; price, partner and dates are read from the database, not from the browser.
4. Comparison on the admin list: "Best price of N quotes" or "+X% vs best" across competing requests of the same currency.
5. Jobs with no client trip appear on the dispatch board under their service date and partner name.

Open points for you:
- The accepted partner net price is stored on the job (`cost_amount`, `cost_currency`) but Finance still computes cost from the quote lines. Decide whether the
  partner price should replace the line cost for linked trips.
- The partner has no screen yet to enter the driver and vehicle for an accepted job; for now assign it from the Dispatch Board.
- Competing quotes in different currencies are not compared (no price conversion), by design.

## Phase 5 (done): the website now matches what the bank was told
The business plan sent to the bank says there is no tour operator activity and that tour, transfer, booking and deposit features stay off
until the Tourism Authority issues a Tourism Enterprise Licence. The live site sold helicopter tours and took deposits, which contradicts that.
Verified with `tsc`, a full `next build` (97 pages) and real requests against both modes. Not tested on Vercel.

One switch controls it: `NEXT_PUBLIC_TOUR_OPERATOR_ENABLED` (see `lib/features.ts` and `proxy.ts`). **It is OFF unless set to `true`.**

While OFF:
- `/` is a retail home page (hair, perfumery and cosmetics, WhatsApp ordering). `/about`, `/contact`, `/policies/terms` and `/policies/privacy`
  show retail content (terms of sale, returns, privacy, company details with the BRN).
- `/destinations`, `/experiences`, `/bespoke`, `/journeys`, `/portal`, `/partners`, `/reviews`, `/driver` and `/careers` return 404.
- Every tour-related API route (enquiries, quotes, accept, payments, partner requests, driver, portal, flight tools) returns 403.
- The scheduled jobs answer "skipped" instead of failing. The announcement marquee, tour footer links and WhatsApp tour message are gone.
- The admin area still works (login, finance, dispatch pages). Its sidebar shows "Tour operator mode: OFF (licence pending)".

To switch the DMC side on after the licence is issued: set `NEXT_PUBLIC_TOUR_OPERATOR_ENABLED=true` in Vercel and redeploy. The value is baked in at build
time, so a redeploy is required. The retail pages stay available at `/shop`.

To test the tour features yourself in the meantime (partner requests, quotes, portal), put `NEXT_PUBLIC_TOUR_OPERATOR_ENABLED=true` in `.env.local`
and restart `npm run dev`. Do not set it on Vercel before the licence.

Review before publishing: the retail Terms of Sale and Privacy Policy are sensible defaults (7-day returns on unused sealed items, no returns on worn or opened
hygiene items, faulty items replaced or refunded). Check them against your intentions and, ideally, have a lawyer read them.
Not built yet: a product catalogue, cart and card checkout. Orders currently go through WhatsApp.

## Phase 6 (done): polish, without removing any feature
Built on your uploaded project (your newer home page and journeys designs are untouched). Verified with `tsc`, full production builds in both
modes (tour switch ON and OFF, 99 pages each) and a real headless browser at phone, tablet and desktop widths.

- **Navigation.** Phones had no menu at all: the links were hidden below 768px and nothing replaced them. There is now a full-screen mobile menu
  (opens from a hamburger, closes with Escape, the close button or a link tap, locks background scrolling, includes language and currency and a
  WhatsApp button). Every page now shows the same seven links with the current page highlighted (before, each page showed a different subset).
  Tablets use the menu below 1024px. The retail shop header has its own menu.
- **Announcement bar.** The fallback messages mentioned an offer that expired on October 31 and a route that is no longer news. They are now
  evergreen. Your live marquee from the database is unchanged.
- **Home page.** The Iconic Experiences cards work with keyboard and touch as well as hover, and the label says "Hover or tap to explore".
- **Search and sharing.** Each page has its own title and description (previously every page had the same title), the root has social-sharing tags,
  a theme colour for phone browsers and structured data, plus `sitemap.xml` and `robots.txt`. Both follow the tour switch: while it is OFF only the
  retail pages are listed, and admin, portal, driver and API paths are never indexed.
- **Branded 404, error and loading screens** replace the plain defaults.
- **Accessibility.** Visible gold keyboard focus on every control, and animation (the marquees) pauses for visitors whose device asks for reduced motion.
- **Merged the pending fixes** that your upload was missing: the partner quotation fix, the tour operator switch (`proxy.ts`, `lib/features.ts`), the SQL files and the flight-watch workflow.

Optional clean-up: these files in `public/` are not used anywhere in the code and can be deleted (about 0.9 MB):
`logo.png.png`, `logo-light.png.png`, `logo-light2.png`, `logo.png.jpg`, `file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg`.

Not changed on purpose: gold text on light backgrounds is below recommended contrast in places. Your theme already has a darker gold
(`gold-dark`) for this; use it on light sections when you next edit those pages.

## Phase 7 (done): the transport Auto-Dispatch engine
The first piece of the "airport to departure" engine: a transfer is offered to your best licensed supplier automatically, and if they decline
or stay silent it moves to the next one, with no phone calls from you. It builds on the quote lines, the flight watcher and the driver job cards you already have.

**How it works**
1. In Operations & Bookings, press **Auto-dispatch** on a transfer line. The price offered to suppliers is that line's own net cost (cost x passengers), the
   pickup time comes from the client's flight (or you type it once), and it only starts once the client's deposit is in (you can override).
2. The engine ranks eligible suppliers: 55% on-time record, 30% acceptance record, 15% fairness (who has waited longest for work). New suppliers start neutral.
   A supplier is eligible only if they are active, of type transport, switched on for auto-dispatch, their vehicle class fits, and the earliest expiry of their
   licence, insurance and vehicle papers is after the pickup date. Expired papers remove them from the list automatically.
3. The best supplier gets a WhatsApp or email with a private link. The reply window shrinks as pickup approaches: 3 hours (more than 3 days out), 60 minutes
   (1 to 3 days), 20 minutes (6 to 24 hours), 10 minutes (under 6 hours).
4. On the offer page the supplier sees route, time, passengers, flight, child seat and price, enters the driver name, phone and plate, and accepts or declines.
   Accepting assigns the job in one step, records the price and the supplier, and sends the driver their job card link. Declining offers it to the next supplier at once.
5. If nobody answers, the 5-minute scheduler expires the offer and offers the next supplier. If no supplier is left, or the pickup is less than 2 hours away and the
   job is still unassigned, you are alerted once (email and WhatsApp when configured).
6. Admin > **Auto-Dispatch** shows every job, who it is with, who declined, and lets you Nudge, Stop or Restart. It is also where you switch suppliers on, set their
   papers expiry and vehicle classes, and see each supplier's on-time and acceptance record. The Dispatch Board shows "Offered, awaiting reply" or "Needs you".

**Set up (in this order)**
1. Run `supabase/section-6-auto-dispatch.sql` in the Supabase SQL editor (after Section 5). It also adds `supplier_bookings.driver_email`, which the manual booking
   route and the flight watcher write and read but your table did not have.
2. In B2B Partners make sure your transport suppliers have partner type `transport` and status active. Then open Admin > Auto-Dispatch, tick auto-dispatch, enter
   the papers expiry date and (optionally) vehicle classes, and save.
3. Add the `dispatch.yml` workflow (it uses the same `SITE_URL` and `CRON_SECRET` secrets as flight watch).
4. Test with one fake booking and two test suppliers before using it for real.

**Tested:** the dispatch decisions run in PostgreSQL and passed 11 scenario tests on a mock of your real table layout (best supplier first, no double offers, decline
cascade, expiry and escalation, expired offer links refused, accept assigns everything, double accept refused, vehicle class filter, papers expiring before the
pickup date, cancel). The offer page was tested in a phone-size browser with mocked data. Not tested against your live database, Resend or WhatsApp.

**Limits:** suppliers are paid the fixed offered price (no bidding yet). WhatsApp text to a supplier who has not messaged you in 24 hours needs an approved template, so
email is the reliable channel until templates exist. Departure transfers are dispatched the same way but are not created automatically from the departure flight yet.
This is tour operator activity, so it follows the tour switch: it stays off (404 and 403) until the licence is issued.

Also changed: the marketing banner, footer and floating chat button no longer appear on admin, driver, supplier-offer and partner-dashboard screens.

## Full review and fix round (27 Dec 2026)
Verified: `tsc` clean, `next build` generates 109 pages in retail mode and with the tour switch on, and the same build passes with `SUPABASE_SERVICE_ROLE_KEY` missing.
Live: production deploys READY on `peaceandafrova.com` (Cloudflare DNS only, Vercel certificate).

| # | Finding | Fix |
|---|---|---|
| 1 | `next build` failed: `<TurnstileGate />` had no `children` prop (`next dev` hid it). | `children` made optional in `TurnstileGate.tsx`. |
| 2 | Next 16.4.2 carried 7 advisories, including cross-user cache leaks relevant to Cache Components. | `next` and `eslint-config-next` pinned to 16.4.5. Remaining `npm audit` items are dev tooling only. |
| 3 | Guest VIP pass read `supplier_bookings` straight from the browser with the public key; driver details re-locked after the trip started. | Server route `/api/portal/hub` checks the owner, hides driver name and plate until 10 days before travel (`lib/driver-unlock.ts`, no lower bound), no-store. The page polls every 30 s. |
| 4 | Two admin lists (`ADMIN_EMAILS` for APIs, `admin_emails` table for RLS) could disagree and produce 403 on admin screens. | `/api/admin/session` is the single gate, reports a mismatch banner, login and layout use it. Both lists must contain the admin email. |
| 5 | LIKE wildcards in the portal and partner email lookups (`%`, `_`). | `likeLiteral()` in `lib/portal-auth.ts`. |
| 6 | `/api/send-amendment` and `/api/concierge-request` accepted any ref and any client name. | Ref format check, miss rate limit, booking must exist, name read from the database, quote must not be Accepted, errors logged and generic. |
| 7 | VIP pass QR pointed at `?ref=` and the scan page showed "Invalid Voucher Link". | QR encodes `/driver/scan?voucherId=...&client=...`. |
| 8 | Live Supabase (read-only audit): the public key could read supplier job links, bookings, customers, enquiries, quotations, payments and partners; 29 legacy permissive policies. `service_requests`, `partner_quotations`, `dispatch_offers` had no privilege for signed-in users. | `supabase/section-8-close-open-policies.sql` applied (rollback in `section-8-rollback.sql`). Anonymous now reads only public content; admin reads through `is_admin()`. |
| 9 | Vercel: `SUPABASE_SERVICE_ROLE_KEY` missing; `NEXT_PUBLIC_SUPABASE_URL` held a dashboard page address. Every deploy of this round failed or could not sign in. | Both corrected; `ADMIN_EMAILS` and `ADMIN_ALERT_EMAIL` added. `NEXT_PUBLIC_TOUR_OPERATOR_ENABLED` is not set, so the tour side stays off. |
| 10 | No password recovery. Recovery emails pointed at localhost. | `/admin/forgot-password`, `/admin/reset-password`, `/admin/account` (current password required, other sessions signed out), one rule in `lib/password-policy.ts`. Supabase Site URL and Redirect URLs set to the live domain. |
| 11 | No security headers. | `X-Frame-Options`, `frame-ancestors 'self'`, `nosniff`, referrer and permissions policies; `X-Powered-By` removed. No full CSP yet. |
| 12 | `/api/apply` created its service-role client at import time, so a missing key failed the whole build. | Client created per request through `lib/supabase-admin.ts`. |

## Open items
1. Create the `cvs` storage bucket as **private** before the tour side is switched on (it does not exist; careers is blocked while the switch is off).
2. Leaked-password protection in Supabase (plan dependent).
3. Content-Security-Policy, tested against Turnstile, Supabase and fonts.
4. Confirm the Resend domain `peaceandafrova.com` is Verified.
5. `npm audit fix` for dev-tooling advisories; about 289 ESLint errors (mostly `any`) do not block the build.
6. Not built: Trip Companion (PWA, push, offline itinerary; needs `section-7-push-notifications.sql`) and Live Arrival tracking.
7. Not tested against real Resend, WhatsApp or push services, or on real devices.

## Journey estimate, draft quote and guest link (28 Dec 2026)

Found from a real booking test:
1. The instant estimate priced only 4 of 9 experiences, ignored a hotel the guest already had, party size, chauffeur and extra islands. Fixed: one shared `lib/estimator.ts` used by the form and the server. Rates marked "(set)" were already yours; the others are starting values to replace.
2. The automatic draft quote saved no lines: `quotation_items` requires `vat_amount` and `total_line`, which the code omitted, and the error was swallowed. Fixed, and a failed draft is now reported in the admin email. The server rebuilds the estimate from the guest's choices and no longer trusts a price from the browser.
3. Save in the Quote Builder created a new quote each time (`existing_ref` was ignored) and left the draft behind. Fixed: Save updates the same quote and gives a DRAFT- reference its client reference. A quote already accepted cannot be edited.
4. The builder now shows which of the guest's choices are in the quote and which are missing, and asks before removing a line.
5. The emailed link opened the sign-in-only hub. It now opens the proposal (`/portal/quote?ref=`) with no sign-in. The sign-in page gained "Email me a sign-in link" (no password) and returns the guest to the page they wanted. `/api/send-quote` refuses a DRAFT- reference.

Open: replace the bank placeholders shown to guests (`[Your Bank Name - MCB / SBM]`, `[To be added]`); Supabase Redirect URLs must allow `https://peaceandafrova.com/portal/**`; Supabase's built-in email sender is rate limited, so connect Resend as custom SMTP before guests rely on sign-in links.

## Email layout and test-data cleanup (28 Dec 2026)

- New shared layout `lib/email-layout.ts` (table based, inline styles, EN and FR, anti-phishing "Stay safe" panel, legal footer with BRN and address).
- Supabase sign-in, sign-up and reset emails use the same design (`supabase/email-templates/*.html`, built by `scripts/build-auth-emails.ts`) and are sent through Resend SMTP.
- Converted to the layout: quote, enquiry auto-reply, balance reminder, abandoned-quote reminder, balance-paid confirmation, trip update, portal invite, review thank-you, driver job assignment, partner approval, partner and admin notifications (`lib/notify.ts`), flight-delay notice to the guest.
- Left on the old plain layout on purpose: flight-delay email to drivers, admin-only alerts (`flight-watch.ts`, amendment, concierge request, partner application).
- Live database: one empty draft quote (`DRAFT-2026-RHAJEWT9`) and one test "Valued Guest" customer row deleted. No schema changes.
- Deferred by the owner: estimator placeholder rates, Sensitive flag on `OPENWEATHER_API_KEY`, Resend domain check, real-phone Live Arrival test.

## Careers end to end (28 Dec 2026)

- Found: the `cvs` bucket did not exist (any application with a CV failed), the form never sent `job_id` (every application was refused), and CV links were public URLs.
- Live database (migration `careers_private_cv_bucket`, also saved as `supabase/section-10-careers-cvs.sql`): private `cvs` bucket (5 MB, PDF and Word only, no storage policies so only the server can touch it); `applications.cv_path`, `reviewed_at`, `notes`; one application per person per job (unique index); status limited to New, Reviewing, Shortlisted, Interview, Rejected, Hired.
- `/api/apply`: server checks the job is open, validates and lowercases input, checks the file's real type (not just its name), stores the CV under a random name, removes the file if the save fails, honeypot against bots, emails the applicant a confirmation and alerts the admin address.
- New admin page `/admin/careers`: filter by status, search, open CV through a 60 second signed link, change status, private notes. The CV never has a public address.

## Content-Security-Policy (28 Dec 2026)

- `next.config.ts` now sends a full CSP instead of only `frame-ancestors`. Allowed outside origins: Cloudflare Turnstile (script, frame, connect), the Supabase project (connect, images), Unsplash and Cloudinary (images; Cloudinary also video), Google Maps (frames), open.er-api.com (exchange rate). Objects, `<base>`, foreign form posts and foreign framing are blocked; production also upgrades insecure requests.
- Known limit: Next.js and Tailwind need inline scripts and styles, so `script-src` and `style-src` keep `'unsafe-inline'`. A nonce-based policy would force every page to render dynamically; revisit if the site moves off partial prerendering.
- To allow a new third-party service, add its origin to the matching directive in `next.config.ts`.
- Tested on a production build: 19 pages, 0 violations; a foreign script and a foreign frame injected on purpose were both blocked. Not covered: signed-in pages (portal hub, driver job, admin dashboard) and the live Turnstile and Maps responses.

## Dependencies and lint (28 Dec 2026)

- `npm audit`: 9 findings (1 critical, all in dev tooling: cross-spawn, minimatch, semver) cleared to 0 with `npm audit fix`.
- Updated to the latest compatible versions: next 16.5.3 and react / react-dom 19.3.1 (kept as exact pins, as before), eslint-config-next 16.5.3, @supabase/supabase-js 2.121, resend 6.51, recharts 3.11, lucide-react 1.96, tailwindcss and @tailwindcss/turbopack 4.3.5, @types/react 19.3.4. Not taken on purpose: eslint 10, typescript 7, @types/node 26 (major versions).
- ESLint: 393 problems (304 errors) down to 0 errors. Fixed: 60 unescaped quotes in page text, 59 unused imports and variables, three policy pages that defined a component inside the page (moved out), six `@ts-ignore` comments replaced with real types, `catch (e: any)` replaced by `errMsg()` from `lib/errors.ts`.
- Bug found and fixed on the way: the guest itinerary weather card always used Mauritius, because it read the destination before the booking had loaded.
- Kept as warnings (not errors) in `eslint.config.mjs`: `no-explicit-any` (146, Supabase rows are untyped; the proper fix is a generated, typed Supabase client) and `set-state-in-effect` (19, load-on-open pattern). `<img>` warnings (19) are left: images come from Unsplash and Cloudinary.
- Re-tested on the new versions: type check, production build, 21 careers checks, 19 policy pages with zero CSP violations, 19 guest and admin checks, 16 Live Arrival checks, journey form and magic-link browser tests.

## Trip Companion (28 Dec 2026)

- Installable app: `app/manifest.ts` (standalone, brand colours), icons in `public/icons/` and `app/apple-icon.png` cut from the square logo. Guests see an "Add to your home screen" button (Android and desktop) or the Share-sheet instruction (iPhone).
- Offline itinerary: `public/sw.js` keeps the guest portal pages and static files; the itinerary page also saves the last loaded booking on the device and, with no signal, shows it with a clear "You are offline" banner. A booking that no longer exists is never served from the saved copy.
- Push alerts (free, `web-push` library, no third-party service): guests turn them on from the Trip Companion card on the itinerary and hub pages. Alerts sent: flight delay (from the flight watch) and "Your driver is on the way" (first shared position of a trip). Dead devices are removed automatically; at most 5 devices per booking.
- Database: `supabase/section-7-push-notifications.sql` (`push_subscriptions`, row security on, no policies: server only).
- Needs two environment variables in Vercel: `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (generate with `npx web-push generate-vapid-keys`). Optional: `VAPID_SUBJECT` (defaults to `mailto:hello@peaceandafrova.com`). Without them the alerts button is hidden and nothing else changes.
- Tested: 14 push API checks (subscribe, validation, real encrypted and signed delivery to a local push endpoint, 410 clean-up, device limit, unsubscribe, driver first-position alert only once), browser test of the card, service worker and offline itinerary, plus all earlier suites. Not tested: real phones, real push services (Google, Apple), iOS home-screen install.

## Quote and payment alerts, guest security code (28 Dec 2026)

- Idea taken from how Jumia uses web push to win back abandoned carts (web.dev case study). The Trip Companion card now also appears on the proposal page ("Remind me about my proposal"). The abandoned-quote and balance-reminder jobs send a phone alert next to the email for guests who turned it on. The email stays the fallback. Same `push_subscriptions` table and keys, no database change. A quote reference (not only a booking) can now subscribe, with the same credential the proposal page already uses.
- Security code: `lib/guest-code.ts` works out a short code per booking (for example `K7M-Q4R`) from the reference with a server secret, so nothing is stored. It is shown on the proposal, itinerary and hub pages and printed in the quote, abandoned-quote, balance-reminder, balance-received, update and flight-delay emails and in every push alert. A message about a booking without the code is not from us.
- The secret is `GUEST_CODE_SECRET`, or the Supabase service key if that is not set. Optional: set `GUEST_CODE_SECRET` in Vercel (Sensitive) so the codes do not change if the service key is ever rotated. Changing it changes every guest's code.
- Not covered: sign-in emails sent by Supabase itself (no booking to attach a code to), the driver and admin-only emails, send-amendment, concierge and partner emails.
- Tested: 15 checks on the new paths (codes stable and different per booking, proposal subscribe, real encrypted alerts decrypted and read back, both cron emails and pushes carry the code, no repeat sends) plus all earlier suites. Not tested: real phones and push services.

### Lessons from the Trip Companion launch (28 Dec 2026)

- A new table in this project starts with no permission for the server role. Every new table script must end with `grant ... to service_role` (see `supabase/section-7-push-notifications.sql`), or the first live write fails with "permission denied" while local tests pass.
- The alerts card now shows "on" only after the server confirms the device is saved (`TripCompanion.tsx`), so a stale browser subscription cannot show a false "on".
- Confirmed on a real phone: proposal alert subscribes and the test alert arrives with the security code.

## Mission clock and guest confirmations (28 Dec 2026)

- Idea from how SpaceX broadcasts keep one mission-elapsed tile on screen and show slips honestly. `app/components/TripCountdown.tsx` sits at the top of the itinerary and hub pages: days to arrival, five booking steps (Accepted, Deposit, Preferences, Balance, Driver details), the next thing the guest has to do, and a plain "Flight change: your pickup moved from 14:10 to 15:05" line when the flight watch moved the pickup. The rules are pure functions in `lib/trip-countdown.ts` (Mauritius date, not UTC). No database change.
- The tile is hidden two weeks after arrival because a booking has no end date. The flight-change line shows on the itinerary only (the hub does not load pickup times).
- The itinerary API no longer sends raw pickup fields to the browser; it sends the computed `schedule_change` only.
- Guests now get a confirmation email (with their security code) after "Tailor this proposal" and after a concierge request: `lib/guest-ack.ts`. The address comes from our records, never from the request. Admin copies are unchanged. A missing address or a mail failure never fails the request.
- Not done: sign-in emails still come from Supabase without a booking code (see the discussion in chat).
- Tested: 14 rule checks (dates, steps, timezone edge, change detection), 12 API checks (both confirmations, escaping, no-address case, admin copies unchanged, pickup fields stripped, driver details still locked), browser screenshot of the tile, plus all earlier suites.

### Tailor requests now show on the admin dashboard (28 Dec 2026)

- A guest's "Tailor this proposal" request was saved but only visible on the Operations & Bookings page, which lists paid bookings. A proposal that is not accepted yet never appears there, and Pending requests also block the guest from accepting. The admin dashboard now has a red card per pending request (client, reference, wording, quoted total) with Open quote, Adjust price, Mark handled and Decline. Handling it lets the guest accept again.

## Full proposal breakdown, USD total fix and airport route map
- `app/api/portal/quote/route.ts`: the guest proposal now includes the quote lines (description, service date, guests, line total). Whitelisted fields only, so `supplier_cost`, `sell_price` and `vat_amount` never leave the server.
- `app/portal/quote/page.tsx`: new "What is included" list with services, discount, VAT, service credit and total.
- Currency bug: the builder stores `exchange_rate` as MUR to foreign (0.021079 for USD) but the guest page divided by it, so a USD proposal showed about 4.35 million. It now multiplies. Older quotes that stored foreign to MUR (rate above 1 for USD, EUR, GBP) still divide.
- Live data check for `PA-2026-RVQP833P`: the database total did change after the adjustment (90,034.51 to 91,752.72 MUR, babysitting line added, 1 percent discount). The page was showing it wrongly, not the builder saving wrongly.
- `lib/route-estimate.ts`, `app/api/portal/route/route.ts`, `app/components/RouteMap.tsx`: airport to stay drive estimate on the itinerary. Hotel is looked up on OpenStreetMap Nominatim, the road route comes from OSRM (both free, server side only, so the CSP is unchanged). If either fails it falls back to a straight-line estimate marked "rough estimate". Guests with no hotel on file pick an area. Drawn as an offline SVG, with Google Maps, Waze and Apple Maps links, and cached on the phone.
- Not tested against the live OSRM and Nominatim services (the sandbox cannot reach them): response shapes follow their public docs and are covered by mocks.

## Tailor requests answer themselves (28 Dec 2026)
- `lib/proposal-update.ts`: `notifyProposalResult` emails the guest (address from our records, with their security code and a link to the proposal) and sends a push alert if they turned alerts on. Outcomes: updated, or declined (polite reply, original quote stands).
- `app/api/send-quote/route.ts`: pressing Send on a quote with an open request IS the reply. The guest gets the "tailored proposal is ready" email and alert, the request closes (`counter_offer_status` Accepted), `sent_at` is refreshed and the abandoned-quote clock restarts. If the email fails, the request stays open and the admin sees an error.
- `app/api/process-counter-offer/route.ts` and `app/admin/page.tsx`: Mark handled, Adjust price and Decline now email the guest as well, and the dashboard warns if that email could not be sent.
- `app/admin/quote/ClientBuilder.tsx`: amber banner with the guest's request while one is open.
- `app/portal/quote/page.tsx`: while a request is open the guest sees "We are tailoring your proposal" and the Accept and Tailor buttons are hidden (the server already refused acceptance). After it closes they see "Updated following your request". Price formatting moved to `lib/quote-money.ts`, shared with the email.
- `app/api/cron/tailor-watch/route.ts` and `vercel.json`: 04:00 UTC (08:00 Mauritius) each day, one email to the admin listing any request still open. Stops by itself once closed. Needs the existing `CRON_SECRET`; uses `ADMIN_ALERT_EMAIL` or hello@peaceandafrova.com.
- Tested with mocks: 14 API checks, 5 browser checks, and the earlier dashboard test still passes. Not tested: real Resend delivery and a real phone push for this alert.

## Guest payments, receipts and the Payments screen (28 Dec 2026)
- Finding: `/api/confirm-payment` and `/api/pay-balance` existed but nothing in the app called them, and confirming a deposit emailed the guest nothing. The dashboard card only counted deposits.
- Database (approved, applied live as `payment_notices_and_receipts`, recorded in `supabase/section-9-payments.sql`): table `payment_notices` (RLS on, service role only), `payments.received_amount`, `received_at`, `bank_reference`, and a private storage bucket `payment-proofs`.
- `lib/payments.ts`: `recordReceipt` is the single place a payment becomes real. Amounts are in the quote currency (the bank account is USD). Up to 1 percent short counts as paid in full, or the admin can accept a shortfall. A short transfer is recorded, the guest is emailed the exact amount still to send, and later top-ups add up. Deposit moves the booking to Partially Paid, balance to Paid. Every confirmation emails a receipt (with the security code) and sends a push alert. Any open notice for that payment is closed automatically.
- Guest: `app/components/PaymentPanel.tsx` on the proposal (after acceptance) and on the hub while anything is unpaid. Copy buttons for every bank detail, one reference per payment (`<ref>-DEP`, `<ref>-BAL`), a "choose OUR charges" tip, and an "I have paid" form (amount, date, bank reference, optional JPG, PNG, WebP or PDF up to 4 MB, checked by file signature). `/api/portal/payment-notice` is rate limited and keyed by the booking reference like the other guest pages. The guest and the admin are both emailed.
- Admin: `/admin/payments` (new sidebar link and dashboard card). Notices with a link to the guest's receipt (signed link valid 10 minutes), a confirm form with the amount that actually arrived, "Not found" (emails the guest your note), outstanding deposits and balances, and statement matching: paste or upload the bank statement, we find our references in any CSV or text, propose what each line pays (exact, over, short) and confirm the selected ones in one click. Matching only proposes.
- `app/api/cron/payment-watch` (04:15 UTC daily): nudges a guest who accepted but has not paid after 48 hours (at most once a week, using the existing rate-limit table as memory, so no new column) and emails the admin one summary of notices older than a day and deposits still awaited.
- `/api/confirm-payment` and `/api/pay-balance` now call the same function.
- Tested with mocks: 30 API checks (including short pay then top-up, reject, statement match, cron), 12 browser checks. Earlier suites still pass (ui 19, live arrival, bespoke 8, magic link 7, tailor 6).
- Not tested: a real MCB statement export (matching reads any CSV or text and needs a real sample to tune), real file upload to Supabase Storage, real emails.

## Trips: every enquiry traced from first contact to closed (28 Dec 2026)
- Database (approved, applied live as `journey_tracking`, recorded in `supabase/section-10-journeys.sql`): table `journey_events` (activity log, RLS on, service role only), `enquiries.closed_at / closed_reason / reminders_paused_until`, `quotations.travel_end`.
- `lib/journey.ts` (pure, 47 unit checks): the stage is CALCULATED from existing data, never typed in: New enquiry, Quote in progress, Proposal sent, Guest asked for changes, Awaiting deposit, Planning, Ready to travel, Travelling, Trip finished, Closed. Also the flags (waiting for a quote, guest waiting for a reply, deposit late, payment notice to check, balance due within 7 days, no arrival preferences within 14 days, no driver within 5 days, finished with money outstanding), the reminder schedule and the auto-close rules. Trip end defaults to arrival + 7 days and is marked "assumed".
- `lib/journey-log.ts`: `logJourney` (never throws, optional dedupe window), `loadTrips` (a handful of queries, derives stage per enquiry), `loadTimeline` (logged events plus dates already in the database, so older trips have a history too). Our own reminders and passive page views do not count as "activity", so a silent guest still looks silent.
- Events are now logged from: enquiry received, proposal sent, proposal opened (at most once per 6 hours, from `/api/portal/quote`), tailor request, proposal updated or declined, accepted, payment notice, payment confirmed or short or not found, arrival preferences sent, and the existing abandoned-quote, deposit and balance reminders.
- `app/admin/journeys/page.tsx` (new sidebar link "Trips"): stage chips with counts, needs-attention filter, search, most urgent first. Each trip opens to its dated history and actions: Remind now (the right email for the stage), Pause 7 days, Stop reminders, Resume, Close with a reason, Reopen, Add note, Open quote. API: `app/api/admin/journeys/route.ts` (admin only).
- `app/admin/quote/ClientBuilder.tsx` and `app/api/quote/route.ts`: optional "Trip end date" saved to `quotations.travel_end`.
- `app/api/cron/journey-watch` (04:30 UTC daily, `vercel.json`): sends each guest the right reminder once (proposal unopened day 3, no decision day 7, final notice day 14; arrival preferences at 14 and 4 days before arrival; thank-you with review link after a paid trip ends), never more than one email per guest per run. A proposal with no answer lapses on day 21. A fully paid trip closes 14 days after it ends. A trip with money outstanding never closes by itself. Paused and closed trips are skipped. One summary email to the admin each day: what needs a person, what was sent, what was closed.
- Safety: automatic emails and closing only apply to trips created, sent or booked from `JOURNEY_AUTOMATION_FROM` (default 2026-12-28), so older test data is never emailed. Reminders are skipped when the guest has no email on file.
- Opening your own guest link counts as "opened" (we cannot tell you from the guest).
- Tested with mocks: 47 unit checks, 42 API checks (14 trips across every stage, reminders, auto-close, idempotent second run, digest, all admin actions, view dedupe, trip end saved), 11 browser checks. Earlier suites still pass (payments 30 and 12, tailor 14, 5 and 6, ui, live arrival, bespoke 8, magic link 7). Not re-run: the route-map test (needs its own mock). Not tested: real emails, real cron registration.

## Admin redesign: mission-control look, 14 menu entries become 10 (29 Dec 2026)
- Audit of what each screen does. Overlaps merged under ONE sidebar entry with tabs (no page or feature removed, every old address still works): Dispatch (Live board + Auto-dispatch), Money (Payments + Finance), Partners (Directory and applications + Supplier scorecard), Bookings (Operations desk + Branding approvals, which was not reachable from the menu before). Requests stays separate: it is partner and concierge requests, a different job from Trips (enquiry lifecycle) and Bookings (confirmed bookings and their suppliers).
- `lib/admin-nav.ts`: the single list of screens, groups, tabs and shortcuts. A unit check confirms no route is owned by two entries, no shortcut or label repeats, every admin page is reachable and every route has a page.
- `app/admin/layout.tsx`: black sidebar with grouped sections (Operate, Money, Network, Manage), top bar with breadcrumb and Mauritius clock, mobile drawer, and a command palette (Ctrl or Cmd + K, or "/") that jumps to any screen or opens a new quote. Keyboard: press "g" then d, t, b, x, i, m, p, r, v, c. Sign-in checks and the database-list warning are unchanged.
- `app/admin/admin.css`: scoped to `.adm`. Hairline borders, square corners, no shadows, sans headings, tabular numbers. It also restyles the existing screens without editing each one.
- `app/admin/page.tsx` (Mission control): key-number strip, next arrivals as T-minus countdowns (red inside 3 days, LIVE while travelling), pipeline bars by stage, trips that need a person (from the Trips data), then the unchanged Attention required cards (tailor request buttons included) and recent enquiries.
- Tests: nav unit checks, Trips browser 11, tailor 6, payments UI 12, admin login suite 19 (updated: it looked for "Auto-Dispatch" in the sidebar, which is now a tab), live arrival, bespoke 8, magic link 7, plus palette and shortcut checks.

## Admin polish after first look (29 Dec 2026)
- One content column for every screen (80rem, same left edge as the tab strip). Before, pages centred themselves at different widths, so tabs and headings did not line up.
- Breadcrumb shows the open tab ("Money / Payments") instead of repeating the entry name.
- Buttons: main actions are ink, secondary gold ones are outlined gold (were solid green and solid gold blocks). Cards use white panels with hairlines.
- Requests Hub inner tabs now match the new tab style (behaviour untouched). Finance: chart axis no longer clips "Rs" and rounds to whole thousands; the "Total est. profit" label is readable on the green card (a heading colour rule had hidden it). File pickers and table headers restyled.
- Rate catalog prices show thousands separators (Rs 45,000). Reviews no longer shows empty brackets when a review has no email. Finance chart revenue bars are ink instead of teal.
- Estimator rates now come from market research (Dec 2026). Each rate stores the subcontractor cost and the guest price is cost x MARKUP (1.25), rounded to Rs 50. Catalog net costs are used for transfers, chauffeur and shared sea trips. Ocean & Sailing is now per traveller. Inter-island flights are priced per island (Rodrigues, Reunion, Seychelles). Draft quote lines now carry supplier_cost = sell / 1.25 (was 0.6 x sell), which feeds profit and Auto-dispatch offers.

import { NextResponse, connection } from 'next/server'
import { logJourney } from '../../../../lib/journey-log'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { rateLimit } from '../../../../lib/rate-limit'
import { guestCode } from '../../../../lib/guest-code'

// The emailed link carries the quote reference, which acts as the client's key (8 random characters for new quotes).
export async function GET(req: Request) {
  await connection() // request-time only: never prerender at build (the limiter below catches errors)
  const flood = await rateLimit(req, 'portal-read', 120, 600)
  if (flood) return flood
  const blocked = await rateLimit(req, 'portal-miss', 15, 3600, { peek: true })
  if (blocked) return blocked
  const ref = (new URL(req.url).searchParams.get('ref') || '').trim()
  if (!ref || ref.length > 40 || ref.startsWith('DRAFT-')) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { data, error } = await supabaseAdmin()
    .from('quotations')
    .select('*, enquiries ( customers (full_name) ), bookings ( service_credit ), quotation_items ( description, service_date, pax, total_line, created_at )')
    .eq('booking_ref', ref)
    .single()
  if (error || !data) {
    await rateLimit(req, 'portal-miss', 15, 3600) // count wrong references per visitor
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  // Guests see what they are paying for, never what it costs us: only these sell-side columns are selected above.
  const q = data as any
  q.quotation_items = (q.quotation_items || []).sort((a: any, b: any) => String(a.created_at).localeCompare(String(b.created_at))).map((i: any) => ({ description: i.description, service_date: i.service_date, pax: i.pax, total_line: i.total_line }))
  // Note that the guest opened it (at most once every 6 hours), so "never opened" and "opened, undecided" can be told apart.
  await logJourney({ ref, kind: 'proposal_viewed', actor: 'guest', dedupeHours: 6 })
  return NextResponse.json({ quote: data, guest_code: guestCode(ref) }, { headers: { 'Cache-Control': 'no-store' } })
}

import { NextResponse, connection } from 'next/server'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { rateLimit } from '../../../../lib/rate-limit'
import { pushConfigured, sendTripPush } from '../../../../lib/push'

const noStore = { 'Cache-Control': 'no-store' }
const MAX_DEVICES = 5

/**
 * Guest devices turning trip alerts on or off. Same credential as the itinerary page: the booking reference.
 * Body: { ref, action: 'subscribe' | 'unsubscribe' | 'test', subscription: { endpoint, keys: { p256dh, auth } } }
 */
export async function POST(req: Request) {
  await connection()
  if (!pushConfigured()) return NextResponse.json({ error: 'Alerts are not available yet.' }, { status: 503, headers: noStore })
  const limited = await rateLimit(req, 'portal-push', 30, 3600)
  if (limited) return limited

  const body = await req.json().catch(() => null)
  const ref = String(body?.ref || '').trim()
  const action = body?.action
  const sub = body?.subscription
  const endpoint = typeof sub?.endpoint === 'string' ? sub.endpoint : ''
  if (!ref || ref.length > 40 || ref.startsWith('DRAFT-') || !['subscribe', 'unsubscribe', 'test'].includes(action)) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400, headers: noStore })
  }
  if (!endpoint.startsWith('https://') || endpoint.length > 700) {
    return NextResponse.json({ error: 'Invalid subscription' }, { status: 400, headers: noStore })
  }

  const db = supabaseAdmin()
  // A proposal page can turn alerts on before the guest has accepted: the quote reference is the same credential the page uses.
  const { data: booking } = await db.from('bookings').select('id').eq('booking_ref', ref).maybeSingle()
  const { data: quote } = booking ? { data: null } : await db.from('quotations').select('id').eq('booking_ref', ref).maybeSingle()
  if (!booking && !quote) return NextResponse.json({ error: 'Not found' }, { status: 404, headers: noStore })

  if (action === 'unsubscribe') {
    await db.from('push_subscriptions').delete().eq('endpoint', endpoint).eq('booking_ref', ref)
    return NextResponse.json({ success: true }, { headers: noStore })
  }

  if (action === 'test') {
    const forQuote = body?.kind === 'quote'
    const sent = await sendTripPush(ref, {
      title: forQuote ? 'Alerts are on' : 'Trip alerts are on',
      body: forQuote
        ? 'We will remind you about your proposal and any payment due, and tell you if your trip changes.'
        : 'We will tell you here if your flight changes or your driver is on the way.',
      url: forQuote ? `/portal/quote?ref=${encodeURIComponent(ref)}` : `/portal/itinerary?ref=${encodeURIComponent(ref)}`,
      tag: 'test',
    }, endpoint)
    return NextResponse.json({ success: sent > 0, sent }, { headers: noStore })
  }

  const p256dh = typeof sub?.keys?.p256dh === 'string' ? sub.keys.p256dh : ''
  const auth = typeof sub?.keys?.auth === 'string' ? sub.keys.auth : ''
  if (!p256dh || !auth || p256dh.length > 200 || auth.length > 100) {
    return NextResponse.json({ error: 'Invalid subscription' }, { status: 400, headers: noStore })
  }

  const { error } = await db.from('push_subscriptions').upsert(
    { booking_ref: ref, endpoint, p256dh, auth, user_agent: (req.headers.get('user-agent') || '').slice(0, 200) },
    { onConflict: 'endpoint' }
  )
  if (error) {
    console.error('PUSH SUBSCRIBE ERROR:', error)
    return NextResponse.json({ error: 'Could not turn alerts on' }, { status: 500, headers: noStore })
  }

  // Keep the newest devices only, so one booking cannot collect an unlimited list.
  const { data: all } = await db.from('push_subscriptions').select('id').eq('booking_ref', ref).order('created_at', { ascending: false })
  const extra = (all || []).slice(MAX_DEVICES).map((r: { id: string }) => r.id)
  if (extra.length) await db.from('push_subscriptions').delete().in('id', extra)

  return NextResponse.json({ success: true }, { headers: noStore })
}

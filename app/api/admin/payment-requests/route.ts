import { NextResponse, connection } from 'next/server'
import { requireAdmin } from '../../../../lib/auth-admin'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { logJourney } from '../../../../lib/journey-log'
import { sendGuestAck } from '../../../../lib/guest-ack'
import { paymentState } from '../../../../lib/payments'
import { cancelBooking, previewCancellation, type Resolution } from '../../../../lib/cancellation'
import { balanceDueDate, latestExtension, daysBetween, todayMU, POLICY } from '../../../../lib/policy'

const FROM = 'Peace and Afrova <bookings@peaceandafrova.com>'
const ISO = /^\d{4}-\d{2}-\d{2}$/

const fmtDate = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

async function applyExtension(bookingId: string, date: string, note: string): Promise<{ ok: boolean; error?: string }> {
  const db = supabaseAdmin()
  const { data: b } = await db.from('bookings').select('id, booking_ref, travel_start, payment_status, operations_status').eq('id', bookingId).maybeSingle()
  const bk: any = b
  if (!bk) return { ok: false, error: 'Booking not found' }
  if (bk.operations_status === 'Cancelled' || bk.payment_status === 'Paid') return { ok: false, error: 'Nothing to extend on this booking' }
  if (!ISO.test(date)) return { ok: false, error: 'Choose a date' }
  if (date > latestExtension(bk.travel_start)) return { ok: false, error: `Suppliers must be paid before travel: the latest date is ${latestExtension(bk.travel_start)}` }
  if (date < todayMU()) return { ok: false, error: 'That date has passed' }
  const { error } = await db.from('bookings').update({ balance_due_date: date }).eq('id', bookingId)
  if (error) return { ok: false, error: 'Could not save the new date' }
  // Reminder steps are remembered per due date, so the new date starts a fresh ladder without touching the history.
  const st = await paymentState(bookingId)
  if (st) await sendGuestAck({
    to: st.customer.email, name: st.customer.name, bookingRef: bk.booking_ref, from: FROM,
    subject: `New payment date agreed - Ref: ${bk.booking_ref}`, heading: 'We have agreed a new date',
    intro: `Thank you for letting us know. Your balance is now due on ${fmtDate(date)}, and your services remain reserved.${note ? ` ${note}` : ''}`,
    details: [{ label: 'New due date', value: fmtDate(date) }],
    button: { label: 'Open your payment details', path: `/portal/quote?ref=${encodeURIComponent(bk.booking_ref)}` },
  })
  await logJourney({ ref: bk.booking_ref, kind: 'payment_extended', actor: 'admin', detail: `to ${date}` })
  return { ok: true }
}

export async function GET(req: Request) {
  await connection()
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response
  try {
    const db = supabaseAdmin()
    const today = todayMU()
    const { data: reqs } = await db.from('payment_requests').select('*').eq('status', 'Pending').order('created_at', { ascending: true })
    const requests: any[] = []
    for (const r of (reqs as any[]) || []) {
      const st = await paymentState(r.booking_id)
      if (!st) continue
      const { data: bk } = await db.from('bookings').select('balance_due_date, created_at').eq('id', r.booking_id).maybeSingle()
      const due = (bk as any)?.balance_due_date || (st.booking.travel_start ? balanceDueDate(st.booking.travel_start, (bk as any)?.created_at) : null)
      const pv = r.kind === 'cancel' ? await previewCancellation(r.booking_id) : null
      requests.push({ id: r.id, bookingId: r.booking_id, ref: r.booking_ref, kind: r.kind, guest: st.customer.name, requestedDate: r.requested_date, note: r.note, createdAt: r.created_at, currentDue: due, latest: st.booking.travel_start ? latestExtension(st.booking.travel_start) : null, currency: st.currency, cancel: pv ? pv.q : null })
    }
    // Overdue balances that need a human decision (past the grace days).
    const { data: open } = await db.from('bookings').select('id, booking_ref, travel_start, payment_status, operations_status, balance_due_date, created_at').eq('payment_status', 'Partially Paid')
    const overdue: any[] = []
    for (const b of (open as any[]) || []) {
      if (b.operations_status === 'Cancelled' || !b.travel_start) continue
      const due = b.balance_due_date || balanceDueDate(b.travel_start, b.created_at)
      const late = daysBetween(due, today)
      if (late < POLICY.graceDays) continue
      const st = await paymentState(b.id)
      if (!st || st.balance.paid) continue
      const pv = await previewCancellation(b.id)
      overdue.push({ bookingId: b.id, ref: b.booking_ref, guest: st.customer.name, due, daysLate: late, travelStart: b.travel_start, currency: st.currency, owed: Math.max(st.balance.expected - st.balance.received, 0), latest: latestExtension(b.travel_start), cancel: pv ? pv.q : null })
    }
    return NextResponse.json({ requests, overdue })
  } catch (e) {
    console.error('ADMIN REQUESTS LIST ERROR:', e)
    return NextResponse.json({ error: 'Could not load requests' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response
  try {
    const body = await req.json()
    const db = supabaseAdmin()
    const note = String(body.note || '').trim().slice(0, 400)

    if (body.action === 'extend') {
      const r = await applyExtension(String(body.bookingId || ''), String(body.date || ''), note)
      if (r.ok && body.requestId) await db.from('payment_requests').update({ status: 'Approved', decided_date: body.date, admin_note: note || null, resolved_at: new Date().toISOString() }).eq('id', body.requestId)
      return NextResponse.json(r, { status: r.ok ? 200 : 400 })
    }
    if (body.action === 'decline') {
      const { data: r } = await db.from('payment_requests').select('*').eq('id', body.requestId).maybeSingle()
      if (!r || (r as any).status !== 'Pending') return NextResponse.json({ error: 'Request not found' }, { status: 404 })
      await db.from('payment_requests').update({ status: 'Declined', admin_note: note || null, resolved_at: new Date().toISOString() }).eq('id', body.requestId)
      const st = await paymentState((r as any).booking_id)
      if (st) await sendGuestAck({
        to: st.customer.email, name: st.customer.name, bookingRef: (r as any).booking_ref, from: FROM,
        subject: `About your request - Ref: ${(r as any).booking_ref}`, heading: 'About your request',
        intro: (r as any).kind === 'cancel' ? 'Thank you for your patience. We would like to talk this through with you before anything changes. Our team will be in touch personally.' : 'Thank you for asking. We could not agree that date, but we would like to find one that works. Our team will be in touch personally.',
        details: note ? [{ label: 'Our note', value: note }] : [],
        button: { label: 'Open your portal', path: `/portal/quote?ref=${encodeURIComponent((r as any).booking_ref)}` },
      })
      return NextResponse.json({ ok: true })
    }
    if (body.action === 'cancel-preview') {
      const pv = await previewCancellation(String(body.bookingId || ''), body.chargeOverride === '' || body.chargeOverride == null ? null : Number(body.chargeOverride))
      if (!pv) return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
      return NextResponse.json({ quote: pv.q, currency: pv.currency })
    }
    if (body.action === 'cancel') {
      if (body.confirm !== true) return NextResponse.json({ error: 'Confirm the cancellation first' }, { status: 400 })
      const resolution = String(body.resolution || 'none') as Resolution
      if (!['refund', 'credit', 'none', 'collect'].includes(resolution)) return NextResponse.json({ error: 'Choose what happens to the money' }, { status: 400 })
      const override = body.chargeOverride === '' || body.chargeOverride == null ? null : Number(body.chargeOverride)
      if (override !== null && (!Number.isFinite(override) || override < 0)) return NextResponse.json({ error: 'Check the charge amount' }, { status: 400 })
      if (override !== null && !note) return NextResponse.json({ error: 'Add a note explaining why the charge differs from the policy' }, { status: 400 })
      const r = await cancelBooking({ bookingId: String(body.bookingId || ''), by: body.requestId ? 'guest' : 'admin', reason: String(body.reason || ''), chargeOverride: override, resolution, adminNote: note, requestId: body.requestId || null })
      return NextResponse.json(r, { status: r.ok ? 200 : 400 })
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (e) {
    console.error('ADMIN REQUESTS POST ERROR:', e)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}

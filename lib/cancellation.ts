import { supabaseAdmin } from './supabase-admin'
import { logJourney } from './journey-log'
import { sendGuestAck } from './guest-ack'
import { notifyAdmins } from './admin-mail'
import { paymentState } from './payments'
import { cancellationQuote, addDaysISO, todayMU, POLICY, type CancelQuote } from './policy'
import { formatMoney } from './quote-money'
import { round2 } from './pricing'

const FROM = 'Peace and Afrova <bookings@peaceandafrova.com>'
export type Resolution = 'refund' | 'credit' | 'none' | 'collect'

/** What cancelling this booking today would cost, in the quote currency. Read-only. */
export async function previewCancellation(bookingId: string, chargeOverride?: number | null) {
  const st = await paymentState(bookingId)
  if (!st || !st.booking.travel_start) return null
  const total = round2(st.deposit.expected + st.balance.expected)
  const paid = round2(st.deposit.received + st.balance.received)
  const q: CancelQuote = cancellationQuote({ total, paid, travelStart: st.booking.travel_start, chargeOverride })
  return { st, q, currency: st.currency }
}

export type CancelResult = { ok: true; quote: CancelQuote; currency: string; suppliers: string[]; emailed: boolean } | { ok: false; error: string }

/**
 * Cancels a booking under the policy: records the calculation, stops automation, closes the trip, tells the guest plainly and lists
 * the suppliers a person must still release. Money is never moved from here: a refund is paid by the team, then noted.
 */
export async function cancelBooking(o: { bookingId: string; by: 'guest' | 'admin' | 'system'; reason?: string; chargeOverride?: number | null; resolution: Resolution; adminNote?: string; requestId?: string | null }): Promise<CancelResult> {
  try {
    const pv = await previewCancellation(o.bookingId, o.chargeOverride)
    if (!pv) return { ok: false, error: 'Booking not found' }
    const { st, q, currency } = pv
    const db = supabaseAdmin()
    const { data: cur } = await db.from('bookings').select('operations_status').eq('id', o.bookingId).maybeSingle()
    if ((cur as any)?.operations_status === 'Cancelled') return { ok: false, error: 'This booking is already cancelled' }

    let resolution = o.resolution
    if (q.refund <= 0 && (resolution === 'refund' || resolution === 'credit')) resolution = 'none'
    if (q.owed > 0 && resolution !== 'collect') resolution = 'collect'
    if (q.owed <= 0 && resolution === 'collect') resolution = 'none'
    const creditExpires = resolution === 'credit' ? addDaysISO(todayMU(), POLICY.creditValidMonths * 30) : null

    const { error: insErr } = await db.from('booking_cancellations').insert({
      booking_id: o.bookingId, booking_ref: st.booking.booking_ref, initiated_by: o.by, reason: (o.reason || '').slice(0, 500) || null,
      days_before: q.daysBefore, rate: q.rate, total: q.total, paid: q.paid, charge: q.charge, refund: q.refund, owed: q.owed,
      resolution, credit_expires: creditExpires, currency, admin_note: (o.adminNote || '').slice(0, 500) || null,
    })
    if (insErr) throw insErr

    await db.from('bookings').update({ operations_status: 'Cancelled' }).eq('id', o.bookingId)
    const now = new Date().toISOString()
    await db.from('payment_notices').update({ status: 'Rejected', admin_note: 'Booking cancelled', resolved_at: now }).eq('booking_id', o.bookingId).eq('status', 'Pending')
    await db.from('payment_requests').update({ status: 'Approved', resolved_at: now, admin_note: 'Booking cancelled' }).eq('booking_id', o.bookingId).eq('status', 'Pending')

    // Stop automatic dispatch and list who a person must still release.
    const { data: jobs } = await db.from('supplier_bookings').select('id, service_description, supplier_name, status').eq('quotation_id', st.booking.quotation_id)
    const suppliers: string[] = []
    for (const j of (jobs as any[]) || []) {
      await db.from('dispatch_offers').update({ status: 'cancelled' }).eq('job_id', String(j.id)).eq('status', 'sent')
      suppliers.push(`${j.supplier_name || 'Supplier'}: ${j.service_description || 'service'} (${j.status || 'booked'})`)
    }

    // Close the trip so no reminder or follow-up goes to a guest who has cancelled.
    const { data: quo } = await db.from('quotations').select('enquiry_id').eq('id', st.booking.quotation_id).maybeSingle()
    const enquiryId = (quo as any)?.enquiry_id
    if (enquiryId) await db.from('enquiries').update({ closed_at: now, closed_reason: 'cancelled' }).eq('id', enquiryId)
    await logJourney({ ref: st.booking.booking_ref, kind: 'cancelled', actor: o.by, detail: `${q.tier}; charge ${q.charge} ${currency}; ${resolution}` })

    const m = (n: number) => formatMoney(n, currency)
    const outcome =
      resolution === 'refund' ? `We will return ${m(q.refund)} to you. Our team will write to you to confirm where to send it.`
      : resolution === 'credit' ? `Instead of a refund, ${m(q.refund)} is held as a travel credit, valid until ${creditExpires}. Tell us if you would rather have it returned.`
      : resolution === 'collect' ? `A balance of ${m(q.owed)} remains under the cancellation terms. Our team will contact you about it personally.`
      : 'Nothing further is due from you, and nothing is owed to you.'
    const emailed = await sendGuestAck({
      to: st.customer.email, name: st.customer.name, bookingRef: st.booking.booking_ref, from: FROM,
      subject: `Your booking is cancelled - Ref: ${st.booking.booking_ref}`,
      heading: 'Your booking is cancelled',
      intro: `We are sorry your plans have changed. Your booking has been cancelled under the cancellation terms you accepted. ${outcome}`,
      details: [
        { label: 'Trip total', value: m(q.total) },
        { label: 'Received from you', value: m(q.paid) },
        { label: `Cancellation charge (${Math.round(q.rate * 100)}%, ${q.tier.toLowerCase()})`, value: m(q.charge) },
        ...(q.refund > 0 ? [{ label: resolution === 'credit' ? 'Held as travel credit' : 'To be returned to you', value: m(q.refund) }] : []),
        ...(q.owed > 0 ? [{ label: 'Remaining under the terms', value: m(q.owed) }] : []),
      ],
      button: { label: 'Write to us', path: `/contact?ref=${encodeURIComponent(st.booking.booking_ref)}` },
      footer: 'We hope to welcome you to Mauritius another time. If anything above looks wrong, reply to this email and we will look at it the same day.',
    })
    await notifyAdmins(`Cancelled: ${st.booking.booking_ref}`, [
      `${st.customer.name} (${st.booking.booking_ref}) is cancelled by ${o.by}. ${q.tier}. Charge ${m(q.charge)}, received ${m(q.paid)}.`,
      resolution === 'refund' ? `ACTION: return ${m(q.refund)} to the guest.` : resolution === 'credit' ? `Travel credit ${m(q.refund)} until ${creditExpires}.` : resolution === 'collect' ? `ACTION: ${m(q.owed)} remains to be collected.` : 'No money to move.',
      suppliers.length ? `ACTION: release these suppliers: ${suppliers.join('; ')}` : 'No suppliers were booked.',
    ])
    return { ok: true, quote: q, currency, suppliers, emailed }
  } catch (e) {
    console.error('CANCEL FAILED:', e)
    return { ok: false, error: 'Could not cancel the booking' }
  }
}

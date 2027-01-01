import { supabaseAdmin } from './supabase-admin'
import { logJourney } from './journey-log'
import { sendGuestAck } from './guest-ack'
import { sendTripPush } from './push'
import { DEPOSIT_RATE, round2 } from './pricing'
import { balanceDueDate, POLICY } from './policy'
import { toQuoteCurrency, formatMoney } from './quote-money'
import type { PayType } from './bank-details'

export const SHORT_TOLERANCE = 0.01 // up to 1% short still counts as paid in full (bank fees on small differences)
const FROM = 'Peace and Afrova <bookings@peaceandafrova.com>'

export type PaymentState = {
  booking: { id: string; booking_ref: string; customer_name: string | null; travel_start: string | null; total_amount: number; payment_status: string; quotation_id: string }
  currency: string
  customer: { name: string; email: string | null }
  deposit: { rowId: string | null; expected: number; received: number; paid: boolean }
  balance: { rowId: string | null; expected: number; received: number; paid: boolean }
}

/** Everything about what is owed, in the quote's own currency (the bank account is in USD, guests pay in the quote currency). */
export async function paymentState(bookingId: string): Promise<PaymentState | null> {
  const db = supabaseAdmin()
  const { data: b } = await db.from('bookings')
    .select('id, booking_ref, customer_name, travel_start, total_amount, payment_status, quotation_id, quotations ( currency, exchange_rate, enquiries ( customers ( full_name, email ) ) )')
    .eq('id', bookingId).maybeSingle()
  if (!b) return null
  const q: any = Array.isArray((b as any).quotations) ? (b as any).quotations[0] : (b as any).quotations
  const e: any = Array.isArray(q?.enquiries) ? q.enquiries[0] : q?.enquiries
  const c: any = Array.isArray(e?.customers) ? e.customers[0] : e?.customers
  const { data: rows } = await db.from('payments').select('id, amount, status, payment_type, received_amount').eq('booking_id', bookingId)
  const dep = (rows || []).find((r: any) => r.payment_type === 'Deposit')
  const bal = (rows || []).find((r: any) => r.payment_type === 'Balance')
  const total = Number((b as any).total_amount) || 0
  const depMUR = dep ? Number(dep.amount) : round2(total * DEPOSIT_RATE)
  const balMUR = round2(Math.max(total - depMUR, 0))
  const conv = (mur: number) => round2(toQuoteCurrency(mur, q?.currency, Number(q?.exchange_rate)).amount)
  const currency = toQuoteCurrency(1, q?.currency, Number(q?.exchange_rate)).currency
  const status = String((b as any).payment_status)
  return {
    booking: { id: (b as any).id, booking_ref: (b as any).booking_ref, customer_name: (b as any).customer_name, travel_start: (b as any).travel_start, total_amount: total, payment_status: status, quotation_id: (b as any).quotation_id },
    currency,
    customer: { name: c?.full_name || (b as any).customer_name || 'guest', email: c?.email || null },
    deposit: { rowId: dep?.id || null, expected: conv(depMUR), received: Number(dep?.received_amount) || 0, paid: status === 'Partially Paid' || status === 'Paid' },
    balance: { rowId: bal?.id || null, expected: conv(balMUR), received: Number(bal?.received_amount) || 0, paid: status === 'Paid' },
  }
}

export type ReceiptResult =
  | { ok: true; outcome: 'confirmed' | 'short' | 'already'; remaining?: number; overpaid?: number; emailed: boolean }
  | { ok: false; error: string }

/**
 * The one place a payment becomes real. Records what actually arrived (in the quote currency), moves the booking forward only when
 * the amount covers what is owed (1% tolerance, or the admin accepts the shortfall), and tells the guest either way.
 */
export async function recordReceipt(o: {
  bookingId: string; type: PayType; received: number; receivedOn?: string | null; bankRef?: string | null; acceptShortfall?: boolean; noticeId?: string | null
}): Promise<ReceiptResult> {
  try {
    if (!Number.isFinite(o.received) || o.received <= 0) return { ok: false, error: 'Enter the amount that arrived in the bank' }
    const st = await paymentState(o.bookingId)
    if (!st) return { ok: false, error: 'Booking not found' }
    const db = supabaseAdmin()
    const s = st.booking.payment_status
    if (o.type === 'Deposit' && s !== 'Pending') return { ok: true, outcome: 'already', emailed: false }
    if (o.type === 'Balance' && s === 'Paid') return { ok: true, outcome: 'already', emailed: false }
    if (o.type === 'Balance' && s === 'Pending') return { ok: false, error: 'The deposit has not been confirmed yet' }

    const side = o.type === 'Deposit' ? st.deposit : st.balance
    const cumulative = round2(side.received + o.received)
    const full = cumulative >= side.expected * (1 - SHORT_TOLERANCE) || !!o.acceptShortfall
    const when = o.receivedOn ? new Date(o.receivedOn + 'T12:00:00Z').toISOString() : new Date().toISOString()
    const fields = { received_amount: cumulative, received_at: when, bank_reference: (o.bankRef || '').slice(0, 80) || null, currency: st.currency, status: full ? 'Paid' : 'Pending' }

    let rowId = side.rowId
    if (rowId) {
      const { error } = await db.from('payments').update(fields).eq('id', rowId)
      if (error) throw error
    } else {
      const balMUR = round2(Math.max(st.booking.total_amount - round2(st.booking.total_amount * DEPOSIT_RATE), 0))
      const { data, error } = await db.from('payments').insert({ quotation_id: st.booking.quotation_id, booking_id: o.bookingId, amount: balMUR, payment_type: o.type, ...fields }).select('id').single()
      if (error) throw error
      rowId = data.id
    }

    // Whichever way the money was confirmed (from the notice, the statement match or by hand), any open notice for it is resolved,
    // so nothing stays on the admin's list or in the daily reminder after the payment is complete.
    {
      const closing = { status: 'Confirmed', resolved_at: new Date().toISOString() }
      if (o.noticeId) await db.from('payment_notices').update(closing).eq('id', o.noticeId)
      if (full) await db.from('payment_notices').update(closing).eq('booking_id', o.bookingId).eq('payment_type', o.type).eq('status', 'Pending')
    }

    const ref = st.booking.booking_ref
    const link = (path: string) => `${path}?ref=${encodeURIComponent(ref)}`
    if (!full) {
      const remaining = round2(side.expected - cumulative)
      const emailed = await sendGuestAck({
        to: st.customer.email, name: st.customer.name, bookingRef: ref, from: FROM,
        subject: `Payment received, a small balance remains - Ref: ${ref}`,
        heading: 'We received your payment',
        intro: `Thank you. Your transfer arrived, but it is a little below the ${o.type.toLowerCase()} due, usually because a bank deducted a fee on the way. The remaining amount is shown below.`,
        details: [
          { label: 'Received', value: formatMoney(cumulative, st.currency) },
          { label: `${o.type} due`, value: formatMoney(side.expected, st.currency) },
          { label: 'Still to send', value: formatMoney(remaining, st.currency) },
        ],
        button: { label: 'See how to pay the rest', path: link('/portal/quote') },
        footer: 'Tip: choose "OUR" charges when you send, so the full amount arrives.',
      })
      await logJourney({ ref, kind: 'payment_short', actor: 'admin', detail: `${o.type}: short by ${remaining} ${st.currency}` })
      return { ok: true, outcome: 'short', remaining, emailed }
    }

    let emailed = false
    if (o.type === 'Deposit') {
      await db.from('bookings').update({ payment_status: 'Partially Paid', operations_status: 'Awaiting Suppliers' }).eq('id', o.bookingId)
      await db.from('quotations').update({ quote_status: 'Accepted' }).eq('id', st.booking.quotation_id)
      const dueIso = st.booking.travel_start ? balanceDueDate(st.booking.travel_start, when) : null
      if (dueIso) { const { error: dErr } = await db.from('bookings').update({ balance_due_date: dueIso }).eq('id', o.bookingId); if (dErr) console.error('balance_due_date not saved (run section 12?):', dErr.message) }
      const due = dueIso ? new Date(dueIso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : ''
      emailed = await sendGuestAck({
        to: st.customer.email, name: st.customer.name, bookingRef: ref, from: FROM,
        subject: `Deposit received, your trip is confirmed - Ref: ${ref}`,
        heading: 'Deposit received, your trip is confirmed',
        intro: 'Thank you. We have received your deposit and our team is now securing your services. Your private dashboard has the next steps, starting with your arrival preferences.',
        details: [
          { label: 'Received', value: formatMoney(cumulative, st.currency) },
          { label: 'Balance still to pay', value: formatMoney(st.balance.expected, st.currency) },
          ...(due ? [{ label: 'Balance due by', value: due }] : []),
        ],
        button: { label: 'Open your private dashboard', path: link('/portal/hub') },
        footer: `We will remind you before the balance is due. If you need more time, ask from your portal and we will gladly help. Our payment and cancellation terms are in the proposal you accepted (version ${POLICY.version}).`,
      })
      await sendTripPush(ref, { title: 'Deposit received', body: 'Your trip is confirmed. Tap to set your arrival preferences.', url: link('/portal/hub'), tag: 'payment-received' })
    } else {
      await db.from('bookings').update({ payment_status: 'Paid' }).eq('id', o.bookingId)
      emailed = await sendGuestAck({
        to: st.customer.email, name: st.customer.name, bookingRef: ref, from: FROM,
        subject: `Your trip is fully confirmed - Ref: ${ref}`,
        heading: 'Your journey is fully confirmed',
        intro: 'We have received your final balance. Your full itinerary is in your private portal, and ten days before arrival it unlocks your driver\'s WhatsApp number and plate number.',
        details: [{ label: 'Received', value: formatMoney(cumulative, st.currency) }],
        button: { label: 'View your final itinerary', path: link('/portal/itinerary') },
        footer: 'Your chauffeur will be waiting for you.',
      })
      await sendTripPush(ref, { title: 'Trip fully confirmed', body: 'Final balance received. Your itinerary is ready.', url: link('/portal/itinerary'), tag: 'payment-received' })
    }
    await logJourney({ ref, kind: 'payment_confirmed', actor: 'admin', detail: `${o.type} received` })
    const over = cumulative - side.expected
    return { ok: true, outcome: 'confirmed', emailed, overpaid: over > side.expected * SHORT_TOLERANCE ? round2(over) : undefined }
  } catch (err) {
    console.error('RECORD RECEIPT FAILED:', err)
    return { ok: false, error: 'Could not record the payment' }
  }
}

/** The admin could not find the money: tell the guest plainly and let them check and resubmit. */
export async function rejectNotice(noticeId: string, note: string): Promise<{ ok: boolean; emailed: boolean }> {
  const db = supabaseAdmin()
  const { data: n } = await db.from('payment_notices').select('id, booking_id, booking_ref, payment_type, status').eq('id', noticeId).maybeSingle()
  if (!n || n.status !== 'Pending') return { ok: false, emailed: false }
  await db.from('payment_notices').update({ status: 'Rejected', admin_note: note.slice(0, 300) || null, resolved_at: new Date().toISOString() }).eq('id', noticeId)
  const st = n.booking_id ? await paymentState(n.booking_id) : null
  const emailed = st ? await sendGuestAck({
    to: st.customer.email, name: st.customer.name, bookingRef: n.booking_ref, from: FROM,
    subject: `We could not find your payment yet - Ref: ${n.booking_ref}`,
    heading: 'We could not find your payment yet',
    intro: 'Thank you for letting us know. We checked our bank account and could not match your transfer yet. International transfers can take two to three working days, so it may simply still be on its way.',
    details: [{ label: 'Our note', value: note }],
    button: { label: 'Check the payment details', path: `/portal/quote?ref=${encodeURIComponent(n.booking_ref)}` },
    footer: 'If you have a transfer receipt, please send it again with the "I have paid" button.',
  }) : false
  await logJourney({ ref: n.booking_ref, kind: 'payment_rejected', actor: 'admin', detail: `${n.payment_type}: ${note}`.slice(0, 200) })
  return { ok: true, emailed }
}

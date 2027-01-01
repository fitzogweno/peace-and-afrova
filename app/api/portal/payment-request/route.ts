import { NextResponse, connection } from 'next/server'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { rateLimit } from '../../../../lib/rate-limit'
import { logJourney } from '../../../../lib/journey-log'
import { sendGuestAck } from '../../../../lib/guest-ack'
import { notifyAdmins } from '../../../../lib/admin-mail'
import { paymentState } from '../../../../lib/payments'
import { balanceDueDate, latestExtension, addDaysISO, todayMU } from '../../../../lib/policy'

const REF = /^[A-Za-z0-9-]{6,40}$/
const ISO = /^\d{4}-\d{2}-\d{2}$/
const FROM = 'Peace and Afrova <bookings@peaceandafrova.com>'

// The guest asks for more time or to cancel. Nothing changes here: a person decides, and the guest is told at once that we have it.
export async function POST(req: Request) {
  await connection()
  const limited = await rateLimit(req, 'payment-request', 6, 3600)
  if (limited) return limited
  try {
    const body = await req.json()
    const ref = String(body?.ref || '').trim()
    const kind = String(body?.kind || '')
    const note = String(body?.note || '').trim().slice(0, 600)
    const date = String(body?.date || '').trim()
    if (!REF.test(ref) || ref.startsWith('DRAFT-') || !['extension', 'cancel'].includes(kind)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })

    const db = supabaseAdmin()
    const { data: q } = await db.from('quotations').select('id').eq('booking_ref', ref).maybeSingle()
    const { data: b } = q ? await db.from('bookings').select('id, travel_start, payment_status, operations_status, balance_due_date, created_at').eq('quotation_id', (q as any).id).maybeSingle() : { data: null }
    if (!b) return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
    const bk: any = b
    if (bk.operations_status === 'Cancelled') return NextResponse.json({ error: 'This booking is already cancelled.' }, { status: 409 })
    if (bk.payment_status === 'Paid') return NextResponse.json({ error: 'Your trip is fully paid, so there is nothing to extend.' }, { status: 409 })

    const { data: open } = await db.from('payment_requests').select('id').eq('booking_id', bk.id).eq('kind', kind).eq('status', 'Pending').limit(1)
    if ((open || []).length > 0) return NextResponse.json({ error: 'We already have your request and will reply shortly.' }, { status: 409 })

    let requested: string | null = null
    if (kind === 'extension') {
      if (bk.payment_status !== 'Partially Paid') return NextResponse.json({ error: 'Please pay the deposit first. If that is difficult, write to us and we will help.' }, { status: 409 })
      if (!ISO.test(date)) return NextResponse.json({ error: 'Please choose the date you can pay by.' }, { status: 400 })
      const due = bk.balance_due_date || balanceDueDate(bk.travel_start, bk.created_at)
      const last = latestExtension(bk.travel_start)
      if (date <= todayMU()) return NextResponse.json({ error: 'Please choose a date in the future.' }, { status: 400 })
      if (date <= due) return NextResponse.json({ error: 'Please choose a date after the current due date.' }, { status: 400 })
      if (date > last) return NextResponse.json({ error: `We must pay our suppliers before you travel, so the latest date we can offer is ${last}. If that is not possible, write to us and we will find a way.` }, { status: 400 })
      if (date > addDaysISO(todayMU(), 120)) return NextResponse.json({ error: 'Please choose a nearer date.' }, { status: 400 })
      requested = date
    }

    const { error } = await db.from('payment_requests').insert({ booking_id: bk.id, booking_ref: ref, kind, requested_date: requested, note: note || null })
    if (error) throw error

    const st = await paymentState(bk.id)
    await logJourney({ ref, kind: 'payment_request', actor: 'guest', detail: `${kind}${requested ? ` to ${requested}` : ''}${note ? `: ${note}` : ''}`.slice(0, 300) })
    if (st) {
      await sendGuestAck({
        to: st.customer.email, name: st.customer.name, bookingRef: ref, from: FROM,
        subject: kind === 'extension' ? `We have your request for more time - Ref: ${ref}` : `We have received your request to cancel - Ref: ${ref}`,
        heading: kind === 'extension' ? 'We have your request' : 'We have your request to cancel',
        intro: kind === 'extension'
          ? 'Thank you for telling us early. A member of our team will reply within one working day. Your services stay reserved while we look at it.'
          : 'We are sorry to hear it. A member of our team will write to you within one working day to confirm what applies. Nothing is cancelled until you hear from us, and we will explain the terms clearly before anything is final.',
        details: [...(requested ? [{ label: 'Date you asked for', value: requested }] : []), ...(note ? [{ label: 'Your note', value: note }] : [])],
        button: { label: 'Open your portal', path: `/portal/quote?ref=${encodeURIComponent(ref)}` },
      })
    }
    await notifyAdmins(`${kind === 'extension' ? 'More time requested' : 'Cancellation requested'}: ${ref}`, [
      `${st?.customer.name || 'A guest'} (${ref}) ${kind === 'extension' ? `asks to pay the balance by ${requested}` : 'asks to cancel'}.${note ? ` Note: ${note}` : ''}`,
      'Reply to the guest within one working day.',
    ])
    return NextResponse.json({ success: true })
  } catch (e) {
    console.error('PAYMENT REQUEST FAILED:', e)
    return NextResponse.json({ error: 'Could not send your request. Please write to us and we will help.' }, { status: 500 })
  }
}

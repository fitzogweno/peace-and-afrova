import { NextResponse, connection } from 'next/server'
import { logJourney } from '../../../../lib/journey-log'
import { Resend } from 'resend'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { rateLimit } from '../../../../lib/rate-limit'
import { esc } from '../../../../lib/html'
import { sendGuestAck } from '../../../../lib/guest-ack'
import { paymentState } from '../../../../lib/payments'
import { formatMoney } from '../../../../lib/quote-money'
import { payRef, type PayType } from '../../../../lib/bank-details'
import { balanceDueDate, latestExtension, cancellationQuote, todayMU, POLICY } from '../../../../lib/policy'

const REF = /^[A-Za-z0-9-]{6,40}$/
const MAX_FILE = 4 * 1024 * 1024 // Vercel's request body limit is about 4.5 MB
const TYPES: Record<string, { ext: string; magic: (b: Uint8Array) => boolean }> = {
  'image/png': { ext: 'png', magic: (b) => b[0] === 0x89 && b[1] === 0x50 },
  'image/jpeg': { ext: 'jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 },
  'image/webp': { ext: 'webp', magic: (b) => b[0] === 0x52 && b[1] === 0x49 },
  'application/pdf': { ext: 'pdf', magic: (b) => b[0] === 0x25 && b[1] === 0x50 },
}

async function isCancelled(bookingId: string) {
  const { data } = await supabaseAdmin().from('bookings').select('operations_status').eq('id', bookingId).maybeSingle()
  return (data as any)?.operations_status === 'Cancelled'
}

async function findBooking(ref: string) {
  const db = supabaseAdmin()
  const { data: q } = await db.from('quotations').select('id').eq('booking_ref', ref).maybeSingle()
  if (!q) return null
  const { data: b } = await db.from('bookings').select('id').eq('quotation_id', q.id).maybeSingle()
  return b ? { bookingId: b.id as string } : { bookingId: null }
}

// GET: what the guest owes and where each payment stands. The quote or booking reference is the key, as on the other guest pages.
export async function GET(req: Request) {
  await connection()
  const flood = await rateLimit(req, 'portal-read', 120, 600)
  if (flood) return flood
  const ref = (new URL(req.url).searchParams.get('ref') || '').trim()
  if (!REF.test(ref) || ref.startsWith('DRAFT-')) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const found = await findBooking(ref)
  if (!found) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (!found.bookingId) return NextResponse.json({ hasBooking: false }, { headers: { 'Cache-Control': 'no-store' } })
  const st = await paymentState(found.bookingId)
  if (!st) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data: notices } = await supabaseAdmin().from('payment_notices')
    .select('payment_type, status, amount_claimed, created_at').eq('booking_ref', ref).order('created_at', { ascending: false }).limit(10)
  const pending = (t: PayType) => (notices || []).some((n: any) => n.payment_type === t && n.status === 'Pending')
  const side = (t: PayType) => {
    const x = t === 'Deposit' ? st.deposit : st.balance
    return { expected: x.expected, received: x.received, remaining: Math.max(Math.round((x.expected - x.received) * 100) / 100, 0), paid: x.paid, noticePending: pending(t), reference: payRef(ref, t) }
  }
  const status = st.booking.payment_status
  const active: PayType | null = status === 'Pending' ? 'Deposit' : status === 'Partially Paid' ? 'Balance' : null
  const { data: bx } = await supabaseAdmin().from('bookings').select('operations_status, balance_due_date, created_at').eq('id', found.bookingId).maybeSingle()
  const cancelled = (bx as any)?.operations_status === 'Cancelled'
  const travel = st.booking.travel_start
  const due = travel ? ((bx as any)?.balance_due_date || balanceDueDate(travel, (bx as any)?.created_at)) : null
  const { data: reqs } = await supabaseAdmin().from('payment_requests').select('kind, status').eq('booking_id', found.bookingId).eq('status', 'Pending')
  const total = Math.round((st.deposit.expected + st.balance.expected) * 100) / 100
  const paid = Math.round((st.deposit.received + st.balance.received) * 100) / 100
  const cq = travel ? cancellationQuote({ total, paid, travelStart: travel }) : null
  return NextResponse.json({
    hasBooking: true, currency: st.currency, status, active, deposit: side('Deposit'), balance: side('Balance'), travelStart: travel,
    cancelled, balanceDueDate: due, latestDate: travel ? latestExtension(travel) : null, today: todayMU(),
    pendingRequests: (reqs || []).map((r: any) => r.kind),
    cancelQuote: cq ? { charge: cq.charge, refund: cq.refund, owed: cq.owed, rate: cq.rate, tier: cq.tier, total, paid } : null,
    tiers: POLICY.tiers.map((t) => ({ minDays: t.minDays, rate: t.rate, label: t.label })),
  }, { headers: { 'Cache-Control': 'no-store' } })
}

// POST: the guest says "I have paid". Saved for the admin to check against the bank; nothing is confirmed from here.
export async function POST(req: Request) {
  await connection()
  const limited = await rateLimit(req, 'payment-notice', 8, 3600)
  if (limited) return limited
  try {
    const form = await req.formData()
    const ref = String(form.get('ref') || '').trim()
    const type = String(form.get('type') || '') as PayType
    const amount = Number(form.get('amount'))
    const paidOn = String(form.get('paidOn') || '').trim()
    const bankRef = String(form.get('bankReference') || '').trim().slice(0, 80)
    const file = form.get('proof')
    if (!REF.test(ref) || ref.startsWith('DRAFT-') || !['Deposit', 'Balance'].includes(type)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9) return NextResponse.json({ error: 'Please enter the amount you sent' }, { status: 400 })
    let paidISO: string | null = null
    if (paidOn) {
      const d = new Date(paidOn + 'T12:00:00Z')
      const now = Date.now()
      if (Number.isNaN(d.getTime()) || d.getTime() > now + 2 * 86_400_000 || d.getTime() < now - 90 * 86_400_000) return NextResponse.json({ error: 'Please check the payment date' }, { status: 400 })
      paidISO = paidOn
    }

    const found = await findBooking(ref)
    if (!found || !found.bookingId) return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
    const st = await paymentState(found.bookingId)
    if (!st) return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
    const s = st.booking.payment_status
    if (await isCancelled(found.bookingId)) return NextResponse.json({ error: 'This booking has been cancelled. Please write to us if you believe that is a mistake.' }, { status: 409 })
    if (type === 'Deposit' && s !== 'Pending') return NextResponse.json({ error: 'Your deposit is already confirmed. Thank you.' }, { status: 409 })
    if (type === 'Balance' && s !== 'Partially Paid') return NextResponse.json({ error: s === 'Paid' ? 'Your trip is already fully paid. Thank you.' : 'Please pay the deposit first.' }, { status: 409 })

    const db = supabaseAdmin()
    const { count } = await db.from('payment_notices').select('id', { count: 'exact', head: true }).eq('booking_ref', ref).eq('status', 'Pending')
    if ((count || 0) >= 5) return NextResponse.json({ error: 'We already have several notices waiting. We will confirm them shortly.' }, { status: 429 })

    let proofPath: string | null = null
    if (file instanceof File && file.size > 0) {
      const t = TYPES[file.type]
      if (!t) return NextResponse.json({ error: 'Please attach a photo (JPG, PNG, WebP) or a PDF' }, { status: 400 })
      if (file.size > MAX_FILE) return NextResponse.json({ error: 'The file is too large. Please keep it under 4 MB.' }, { status: 400 })
      const buf = new Uint8Array(await file.arrayBuffer())
      if (!t.magic(buf)) return NextResponse.json({ error: 'That file does not look like a valid image or PDF' }, { status: 400 })
      proofPath = `${ref}/${crypto.randomUUID()}.${t.ext}`
      const { error: upErr } = await db.storage.from('payment-proofs').upload(proofPath, buf, { contentType: file.type, upsert: false })
      if (upErr) { console.error('PROOF UPLOAD FAILED:', upErr.message); return NextResponse.json({ error: 'Could not upload the file. You can send the notice without it.' }, { status: 500 }) }
    }

    const { error } = await db.from('payment_notices').insert({
      booking_ref: ref, booking_id: found.bookingId, payment_type: type, amount_claimed: amount, currency: st.currency,
      paid_on: paidISO, bank_reference: bankRef || null, proof_path: proofPath,
    })
    if (error) throw error

    // Both emails come after the notice is saved, so a mail problem never loses the guest's information.
    const amountText = formatMoney(amount, st.currency)
    await sendGuestAck({
      to: st.customer.email, name: st.customer.name, bookingRef: ref, from: 'Peace and Afrova <bookings@peaceandafrova.com>',
      subject: `We received your payment notice - Ref: ${ref}`,
      heading: 'We received your payment notice',
      intro: 'Thank you. Our team will match it with our bank account and confirm within one business day. International transfers can take two to three working days to arrive.',
      details: [
        { label: 'Payment', value: type }, { label: 'Amount you sent', value: amountText }, { label: 'Date', value: paidISO || '' },
        { label: 'Bank reference', value: bankRef }, { label: 'Proof attached', value: proofPath ? 'Yes' : 'No' },
      ],
      button: { label: 'Check your payment status', path: `/portal/quote?ref=${encodeURIComponent(ref)}` },
      footer: 'We will email you the moment it is confirmed.',
    })
    if (process.env.RESEND_API_KEY) {
      try {
        await new Resend(process.env.RESEND_API_KEY).emails.send({
          from: 'Peace and Afrova <bookings@peaceandafrova.com>',
          to: [process.env.ADMIN_ALERT_EMAIL || 'hello@peaceandafrova.com'],
          subject: `Payment notice: ${st.customer.name} says they paid ${type.toLowerCase()} (${ref})`,
          html: `<p>${esc(st.customer.name)} sent a ${esc(type.toLowerCase())} notice for <strong>${esc(ref)}</strong>.</p><p>Amount: <strong>${esc(amountText)}</strong> (expected ${esc(formatMoney(type === 'Deposit' ? st.deposit.expected : Math.max(st.balance.expected - st.balance.received, 0), st.currency))})<br>Date: ${esc(paidISO || 'not given')}<br>Bank reference: ${esc(bankRef || 'not given')}<br>Proof: ${proofPath ? 'attached, open the Payments page' : 'none'}</p><p><a href="https://peaceandafrova.com/admin/payments">Open the Payments page</a> to check the bank and confirm.</p>`,
        })
      } catch (err) { console.error('ADMIN PAYMENT NOTICE MAIL FAILED:', err) }
    }
    await logJourney({ ref, kind: 'payment_notice', actor: 'guest', detail: `${type}: ${amountText}${bankRef ? ', ref ' + bankRef : ''}` })
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('PAYMENT NOTICE ERROR:', err)
    return NextResponse.json({ error: 'Could not send your notice. Please try again or email us.' }, { status: 500 })
  }
}

import { NextResponse } from 'next/server'
import { requireAdmin } from '../../../../lib/auth-admin'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { paymentState, recordReceipt, rejectNotice } from '../../../../lib/payments'
import { payRef, type PayType } from '../../../../lib/bank-details'
import { matchStatement } from '../../../../lib/statement-match'

// Admin: payment notices to check, deposits still awaited, balances coming up, and statement matching.
export async function GET(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response
  try {
    const db = supabaseAdmin()
    const { data: notices } = await db.from('payment_notices').select('*').eq('status', 'Pending').order('created_at', { ascending: true })
    const claims = await Promise.all((notices || []).map(async (n: any) => {
      const st = n.booking_id ? await paymentState(n.booking_id) : null
      const side = st ? (n.payment_type === 'Deposit' ? st.deposit : st.balance) : null
      let proofUrl: string | null = null
      if (n.proof_path) { const { data } = await db.storage.from('payment-proofs').createSignedUrl(n.proof_path, 600); proofUrl = data?.signedUrl || null }
      return {
        id: n.id, bookingId: n.booking_id, ref: n.booking_ref, reference: payRef(n.booking_ref, n.payment_type), type: n.payment_type, guest: st?.customer.name || '',
        claimed: Number(n.amount_claimed), currency: n.currency, paidOn: n.paid_on, bankReference: n.bank_reference, proofUrl, createdAt: n.created_at,
        expected: side ? Math.max(side.expected - side.received, 0) : null,
      }
    }))
    const claimedIds = new Set(claims.map((c) => c.bookingId))
    const { data: open } = await db.from('bookings').select('id, booking_ref, customer_name, travel_start, payment_status, operations_status, created_at').in('payment_status', ['Pending', 'Partially Paid']).order('travel_start', { ascending: true })
    const waiting: any[] = []
    for (const b of open || []) {
      if (claimedIds.has(b.id) || (b as any).operations_status === 'Cancelled') continue
      const st = await paymentState(b.id)
      if (!st) continue
      const type: PayType = b.payment_status === 'Pending' ? 'Deposit' : 'Balance'
      const side = type === 'Deposit' ? st.deposit : st.balance
      waiting.push({ bookingId: b.id, ref: b.booking_ref, reference: payRef(b.booking_ref, type), guest: st.customer.name, type, currency: st.currency, expected: Math.max(side.expected - side.received, 0), travelStart: b.travel_start, createdAt: b.created_at })
    }
    return NextResponse.json({ claims, waiting })
  } catch (err) {
    console.error('ADMIN PAYMENTS LIST ERROR:', err)
    return NextResponse.json({ error: 'Could not load payments' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response
  try {
    const body = await req.json()
    if (body.action === 'confirm') {
      const type = body.type as PayType
      if (!body.bookingId || !['Deposit', 'Balance'].includes(type)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
      const r = await recordReceipt({
        bookingId: String(body.bookingId), type, received: Number(body.received), receivedOn: body.receivedOn || null,
        bankRef: body.bankRef || null, acceptShortfall: !!body.acceptShortfall, noticeId: body.noticeId || null,
      })
      return NextResponse.json(r, { status: r.ok ? 200 : 400 })
    }
    if (body.action === 'reject') {
      if (!body.noticeId) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
      const r = await rejectNotice(String(body.noticeId), String(body.note || ''))
      return NextResponse.json(r, { status: r.ok ? 200 : 409 })
    }
    if (body.action === 'match') {
      const lines = Array.isArray(body.lines) ? body.lines.map((l: any) => String(l).slice(0, 600)).slice(0, 2000) : []
      return NextResponse.json({ matches: await matchStatement(lines) })
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (err) {
    console.error('ADMIN PAYMENTS ERROR:', err)
    return NextResponse.json({ error: 'Could not process the request' }, { status: 500 })
  }
}

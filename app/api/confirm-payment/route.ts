import { NextResponse } from 'next/server'
import { requireAdmin } from '../../../lib/auth-admin'
import { paymentState, recordReceipt } from '../../../lib/payments'

// Admin records that the DEPOSIT arrived. The Payments page (/admin/payments) is the normal way; this stays for direct calls.
// Without an amount it assumes the full deposit arrived. The guest receives the receipt email either way.
export async function POST(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response
  try {
    const { bookingId, received, receivedOn, bankRef, acceptShortfall } = await req.json()
    if (!bookingId) return NextResponse.json({ error: 'bookingId required' }, { status: 400 })
    const st = await paymentState(String(bookingId))
    if (!st) return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
    const r = await recordReceipt({ bookingId: String(bookingId), type: 'Deposit', received: received ? Number(received) : st.deposit.expected, receivedOn, bankRef, acceptShortfall: !!acceptShortfall })
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 })
    return NextResponse.json({ success: true, alreadyConfirmed: r.outcome === 'already', outcome: r.outcome, emailed: r.emailed })
  } catch (error) {
    console.error('CONFIRM PAYMENT ERROR:', error)
    return NextResponse.json({ error: 'Could not confirm payment' }, { status: 500 })
  }
}

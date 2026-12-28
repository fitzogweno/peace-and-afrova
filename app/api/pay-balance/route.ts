import { NextResponse } from 'next/server'
import { requireAdmin } from '../../../lib/auth-admin'
import { paymentState, recordReceipt } from '../../../lib/payments'

// Admin records that the final balance arrived. The Payments page (/admin/payments) is the normal way; this stays for direct calls.
export async function POST(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response
  try {
    const { bookingId, received, receivedOn, bankRef, acceptShortfall } = await req.json()
    if (!bookingId) return NextResponse.json({ error: 'bookingId required' }, { status: 400 })
    const st = await paymentState(String(bookingId))
    if (!st) return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
    const owed = Math.max(st.balance.expected - st.balance.received, 0.01)
    const r = await recordReceipt({ bookingId: String(bookingId), type: 'Balance', received: received ? Number(received) : owed, receivedOn, bankRef, acceptShortfall: !!acceptShortfall })
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 })
    return NextResponse.json({ success: true, alreadyPaid: r.outcome === 'already', outcome: r.outcome, emailed: r.emailed })
  } catch (error) {
    console.error('PAY BALANCE ERROR:', error)
    return NextResponse.json({ error: 'Could not record the balance payment' }, { status: 500 })
  }
}

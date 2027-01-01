import { NextResponse } from 'next/server'
import { logJourney } from '../../../../lib/journey-log'
import { Resend } from 'resend'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { esc } from '../../../../lib/html'
import { emailLayout } from '../../../../lib/email-layout'
import { sendGuestAck } from '../../../../lib/guest-ack'
import { paymentState } from '../../../../lib/payments'
import { formatMoney } from '../../../../lib/quote-money'
import { errMsg } from '../../../../lib/errors'
import { BANK, payRef } from '../../../../lib/bank-details'

// Daily safety net so nobody has to remember:
//  1. Guests who accepted but have not paid the deposit after 48 hours get one friendly nudge (at most once a week each).
//  2. If any payment notice has waited more than a day, or deposits are still awaited, the admin gets one summary email.
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret || request.headers.get('authorization') !== `Bearer ${cronSecret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const db = supabaseAdmin()
    const now = Date.now()

    // 1. Deposit nudges. The existing request limiter doubles as a "sent recently" memory, so no new column is needed.
    const { data: unpaid } = await db.from('bookings').select('id, booking_ref, created_at, operations_status').eq('payment_status', 'Pending')
    const { data: pendingNotices } = await db.from('payment_notices').select('booking_ref, created_at').eq('status', 'Pending')
    const noticed = new Set((pendingNotices || []).map((n: any) => n.booking_ref))
    let nudged = 0
    for (const b of unpaid || []) {
      if ((b as any).operations_status === 'Cancelled') continue
      const age = now - new Date(b.created_at).getTime()
      if (age < 48 * 3600_000 || age > 21 * 86_400_000 || noticed.has(b.booking_ref)) continue
      const { data: first } = await db.rpc('rate_limit_hit', { p_key: `deposit-nudge:${b.booking_ref}`, p_window_seconds: 7 * 86_400, p_max: 1, p_increment: true })
      if (first === false) continue
      const st = await paymentState(b.id)
      if (!st) continue
      const ok = await sendGuestAck({
        to: st.customer.email, name: st.customer.name, bookingRef: b.booking_ref, from: 'Peace and Afrova <bookings@peaceandafrova.com>',
        subject: `Your deposit secures your trip - Ref: ${b.booking_ref}`,
        heading: 'One step left to secure your trip',
        intro: 'You accepted your proposal, and your deposit is what confirms your services. The bank details are on your proposal page. If you have already paid, press "I have paid" there and we will confirm it quickly.',
        details: [
          { label: 'Deposit', value: formatMoney(st.deposit.expected, st.currency) },
          { label: 'Reference to use', value: payRef(b.booking_ref, 'Deposit') },
          { label: 'Bank', value: `${BANK.bank}, account in ${BANK.accountCurrency}` },
        ],
        button: { label: 'See payment details', path: `/portal/quote?ref=${encodeURIComponent(b.booking_ref)}` },
        footer: 'Tell us if anything is unclear. We are happy to help.',
      })
      if (ok) { nudged++; await logJourney({ ref: b.booking_ref, kind: 'reminder:deposit' }) }
    }

    // 2. Admin summary.
    const old = (pendingNotices || []).filter((n: any) => now - new Date(n.created_at).getTime() > 24 * 3600_000)
    const waitingDeposits = (unpaid || []).filter((b: any) => !noticed.has(b.booking_ref) && now - new Date(b.created_at).getTime() > 24 * 3600_000)
    let emailed = false
    if ((old.length || waitingDeposits.length) && process.env.RESEND_API_KEY) {
      const rows = [
        ...old.map((n: any) => `<p style="margin:0 0 8px 0;"><strong style="color:#4B2A48;">${esc(n.booking_ref)}</strong> says it paid: check the bank and confirm.</p>`),
        ...waitingDeposits.map((b: any) => `<p style="margin:0 0 8px 0;"><strong style="color:#4B2A48;">${esc(b.booking_ref)}</strong> accepted, deposit not received yet.</p>`),
      ].join('')
      const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
        from: 'Peace and Afrova <bookings@peaceandafrova.com>',
        to: [process.env.ADMIN_ALERT_EMAIL || 'hello@peaceandafrova.com'],
        subject: `Payments: ${old.length} notice(s) to check, ${waitingDeposits.length} deposit(s) awaited`,
        html: emailLayout({
          preheader: 'Payments waiting for your attention.', heading: 'Payments waiting',
          bodyHtml: `<p style="margin:0 0 14px 0;">Open the Payments page, paste your latest bank statement and confirm the matches in one click.</p>${rows}`,
          button: { label: 'Open Payments', url: 'https://peaceandafrova.com/admin/payments' },
        }),
      })
      emailed = !error
    }
    return NextResponse.json({ nudged, noticesWaiting: old.length, depositsAwaited: waitingDeposits.length, emailed })
  } catch (err) {
    console.error('PAYMENT WATCH FAILED:', err)
    return NextResponse.json({ error: errMsg(err) }, { status: 500 })
  }
}

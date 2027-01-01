import { NextResponse } from 'next/server'
import { logJourney } from '../../../../lib/journey-log'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { errMsg } from '../../../../lib/errors'
import { sendGuestAck } from '../../../../lib/guest-ack'
import { sendTripPush } from '../../../../lib/push'
import { paymentState } from '../../../../lib/payments'
import { formatMoney } from '../../../../lib/quote-money'
import { balanceDueDate, daysBetween, todayMU, latestExtension, POLICY } from '../../../../lib/policy'
import { notifyAdmins } from '../../../../lib/admin-mail'

const FROM = 'Peace and Afrova <bookings@peaceandafrova.com>'

// The balance ladder. `at` is days relative to the due date (negative = before it). The latest step reached is the only one sent,
// each step is sent once (remembered in the journey log), and nothing is ever cancelled automatically: after the final notice a person decides.
const LADDER = [
  ...POLICY.reminderDays.map((d) => ({ key: `pre${d}`, at: -d })),
  { key: 'due0', at: 0 },
  { key: 'late1', at: 1 },
  { key: 'late3', at: POLICY.graceDays },
].sort((a, b) => a.at - b.at)

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization')
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const db = supabaseAdmin()
  try {
    const today = todayMU()
    const { data: bookings, error } = await db.from('bookings')
      .select('id, booking_ref, travel_start, payment_status, operations_status, balance_due_date, balance_reminder_sent_at, created_at')
      .eq('payment_status', 'Partially Paid')
    if (error) throw error

    let sent = 0, flagged = 0
    for (const b of (bookings as any[]) || []) {
      if (b.operations_status === 'Cancelled' || !b.travel_start) continue
      if (daysBetween(today, b.travel_start) < 0) continue // the trip has started: collecting is a person's job now
      const due: string = b.balance_due_date || balanceDueDate(b.travel_start, b.created_at)
      const rel = daysBetween(due, today) // negative = days before the due date, positive = days late
      const reached = LADDER.filter((s) => rel >= s.at)
      const step = reached[reached.length - 1]
      if (!step) continue
      const { data: prior } = await db.from('journey_events').select('kind').eq('booking_ref', b.booking_ref).like('kind', `reminder:balance:${due}:%`)
      const done = new Set((prior || []).map((p: any) => p.kind))
      if (done.has(`reminder:balance:${due}:${step.key}`)) continue

      const st = await paymentState(b.id)
      if (!st || st.balance.paid) continue
      const left = Math.max(Math.round((st.balance.expected - st.balance.received) * 100) / 100, 0)
      if (left <= 0) continue
      const m = formatMoney(left, st.currency)
      const dueLabel = new Date(due + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
      const ref = b.booking_ref
      const more = `If something has come up, please tell us. Use "Need more time" in your portal and we will gladly agree a new date with you.`
      const copy: Record<string, { subject: string; heading: string; intro: string; footer: string }> = {
        [`pre${POLICY.reminderDays[0]}`]: { subject: `Your balance is due on ${dueLabel} - Ref: ${ref}`, heading: 'A friendly look ahead', intro: `Your trip is coming together. The remaining balance of ${m} is due on ${dueLabel}. Paying by then keeps all your services secured.`, footer: more },
        [`pre${POLICY.reminderDays[1]}`]: { subject: `One week until your balance is due - Ref: ${ref}`, heading: 'Your balance is due in one week', intro: `A gentle reminder that ${m} is due on ${dueLabel}. The payment details are in your portal.`, footer: more },
        [`pre${POLICY.reminderDays[2]}`]: { subject: `Your balance is due tomorrow - Ref: ${ref}`, heading: 'Your balance is due tomorrow', intro: `Your remaining balance of ${m} is due tomorrow, ${dueLabel}. If you have already sent it, thank you, and please press "I have paid" so we can match it quickly.`, footer: more },
        due0: { subject: `Your balance is due today - Ref: ${ref}`, heading: 'Your balance is due today', intro: `Your remaining balance of ${m} is due today. If you have already sent it, thank you, and please press "I have paid" in your portal.`, footer: more },
        late1: { subject: `A quick note about your balance - Ref: ${ref}`, heading: 'We have not received your balance yet', intro: `Your balance of ${m} was due on ${dueLabel} and has not reached us yet. Bank transfers can take a few days, so it may simply be on its way. If you need a little more time, we are glad to help.`, footer: more },
        late3: { subject: `Action needed to keep your booking - Ref: ${ref}`, heading: 'Let us keep your trip safe', intro: `Your balance of ${m}, due on ${dueLabel}, is still outstanding. We are holding your services for you, but we cannot hold them indefinitely. Please pay, or tell us what date works, and we will arrange it. Our team will also contact you personally. If the booking cannot go ahead, the cancellation terms you accepted apply.`, footer: more },
      }
      const c = copy[step.key]
      const emailed = await sendGuestAck({
        to: st.customer.email, name: st.customer.name, bookingRef: ref, from: FROM, subject: c.subject, heading: c.heading, intro: c.intro,
        details: [{ label: 'Balance still to pay', value: m }, { label: 'Due date', value: dueLabel }],
        button: { label: 'Open your payment details', path: `/portal/quote?ref=${encodeURIComponent(ref)}` }, footer: c.footer,
      })
      await sendTripPush(ref, { title: c.heading, body: `Balance ${m}. Tap for the payment details.`, url: `/portal/quote?ref=${encodeURIComponent(ref)}`, tag: 'balance-due' })
      await logJourney({ ref, kind: `reminder:balance:${due}:${step.key}`, detail: emailed ? 'emailed' : 'no email sent' })
      if (!b.balance_reminder_sent_at) await db.from('bookings').update({ balance_reminder_sent_at: new Date().toISOString() }).eq('id', b.id)
      sent++

      if (step.key === 'late3') {
        flagged++
        await notifyAdmins(`Decision needed: balance overdue, ${ref}`, [
          `${st.customer.name} (${ref}) owes ${m}, due ${dueLabel}. The final notice went out today. Travel ${b.travel_start}.`,
          `Choose: extend the date (latest ${latestExtension(b.travel_start)}), keep chasing, or cancel under the policy. Nothing happens automatically.`,
        ])
      }
    }
    return NextResponse.json({ success: true, remindersSent: sent, decisionsFlagged: flagged })
  } catch (error) {
    console.error('BALANCE REMINDER CRON ERROR:', error)
    return NextResponse.json({ error: errMsg(error) }, { status: 500 })
  }
}

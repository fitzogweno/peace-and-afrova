import { NextResponse } from 'next/server'
import { Resend } from 'resend'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { esc } from '../../../../lib/html'
import { emailLayout } from '../../../../lib/email-layout'
import { errMsg } from '../../../../lib/errors'
import { loadTrips, logJourney } from '../../../../lib/journey-log'
import { dueReminders, autoCloseReason, STAGES } from '../../../../lib/journey'
import { sendJourneyReminder } from '../../../../lib/journey-mail'

// The daily follow-up. Nothing here depends on anyone remembering:
//  - guests who have gone quiet get the right reminder at the right time (each at most once, never more than one a day);
//  - a proposal nobody answers lapses after 21 days, a fully paid trip closes itself two weeks after it ends;
//  - the admin gets ONE email listing what was sent and what still needs a person.
// Only trips created or sent from AUTOMATION_FROM on are touched automatically, so old test data stays quiet.
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret || request.headers.get('authorization') !== `Bearer ${cronSecret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const db = supabaseAdmin()
    const now = new Date()
    const trips = await loadTrips({ now })
    const sent: string[] = [], closed: string[] = [], failed: string[] = []

    for (const t of trips) {
      if (t.closedAt || !t.automated || t.paused) continue
      const label = `${t.customer.name} (${t.bookingRef || t.ref || 'enquiry'})`

      const reason = autoCloseReason(t.journey, t.sentAt, now)
      if (reason) {
        await db.from('enquiries').update({ closed_at: now.toISOString(), closed_reason: reason }).eq('id', t.enquiryId)
        await logJourney({ enquiryId: t.enquiryId, ref: t.bookingRef || t.ref, kind: 'closed', actor: 'system', detail: reason })
        closed.push(`${label}: ${reason}`)
        continue
      }

      const due = dueReminders({ j: t.journey, sentAt: t.sentAt, viewed: t.viewed, done: t.done, booking: t.booking, now })
      if (!due.length) continue
      const kind = due[0] // one email per guest per day, the rest follow on later runs
      if (await sendJourneyReminder(kind, t)) {
        await logJourney({ enquiryId: t.enquiryId, ref: t.bookingRef || t.ref, kind: `reminder:${kind}` })
        sent.push(`${label}: ${kind.replace(/_/g, ' ')}`)
      } else failed.push(label)
    }

    // One digest for the admin. Open items repeat daily until someone deals with them, which is the point.
    const open = trips.filter((t) => !t.closedAt)
    const needs = open
      .map((t) => ({ t, flags: t.journey.flags.filter((f) => f.key !== 'end_assumed') }))
      .filter((x) => x.flags.length)
      .sort((a, b) => Number(b.flags.some((f) => f.level === 'alert')) - Number(a.flags.some((f) => f.level === 'alert')))
    let emailed = false
    if ((sent.length || closed.length || needs.length || failed.length) && process.env.RESEND_API_KEY) {
      const counts = STAGES.filter((s) => s.key !== 'closed').map((s) => [s.label, open.filter((t) => t.journey.stage === s.key).length] as const).filter(([, n]) => n > 0)
      const li = (x: string) => `<p style="margin:0 0 6px 0;">${x}</p>`
      const section = (title: string, rows: string[]) => rows.length ? `<h3 style="margin:18px 0 8px 0;color:#4B2A48;">${esc(title)}</h3>${rows.join('')}` : ''
      const html = emailLayout({
        preheader: `${needs.length} trip${needs.length === 1 ? '' : 's'} need you, ${sent.length} reminder${sent.length === 1 ? '' : 's'} sent automatically.`,
        heading: 'Daily trips summary',
        bodyHtml:
          section('Needs you', needs.slice(0, 40).map(({ t, flags }) => li(`<strong>${esc(t.customer.name)}</strong> (${esc(t.bookingRef || t.ref || 'new enquiry')}), ${esc(t.journey.label)}: ${flags.map((f) => esc(f.label)).join('; ')}`))) +
          section('Reminders sent automatically today', sent.map((s) => li(esc(s)))) +
          section('Closed automatically today', closed.map((s) => li(esc(s)))) +
          section('Could not be emailed (check the address)', failed.map((s) => li(esc(s)))) +
          section('Where everything stands', [li(counts.map(([l, n]) => `${esc(l)}: ${n}`).join(' &middot; ') || 'No open trips.')]),
        button: { label: 'Open the Trips board', url: 'https://peaceandafrova.com/admin/journeys' },
      })
      const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
        from: 'Peace and Afrova <bookings@peaceandafrova.com>',
        to: [process.env.ADMIN_ALERT_EMAIL || 'hello@peaceandafrova.com'],
        subject: `Trips: ${needs.length} need you, ${sent.length} reminders sent`,
        html,
      })
      emailed = !error
      if (error) console.error('JOURNEY DIGEST NOT SENT:', error)
    }
    return NextResponse.json({ success: true, reminders: sent.length, closed: closed.length, failed: failed.length, needsAttention: needs.length, digestEmailed: emailed })
  } catch (err) {
    console.error('JOURNEY WATCH ERROR:', err)
    return NextResponse.json({ error: errMsg(err) }, { status: 500 })
  }
}

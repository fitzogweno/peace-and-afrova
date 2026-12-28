import { NextResponse } from 'next/server'
import { requireAdmin } from '../../../../lib/auth-admin'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { loadTrips, loadTimeline, logJourney, type Trip } from '../../../../lib/journey-log'
import { sendJourneyReminder, manualKindFor } from '../../../../lib/journey-mail'
import { errMsg } from '../../../../lib/errors'

const UUID = /^[0-9a-f-]{36}$/i
export const CLOSE_REASONS = ['completed', 'lapsed', 'declined', 'cancelled', 'duplicate', 'other'] as const

const shape = (t: Trip) => ({
  enquiryId: t.enquiryId, customer: t.customer, destination: t.destination, partySize: t.partySize,
  ref: t.ref, bookingRef: t.bookingRef, currency: t.currency, total: t.total,
  stage: t.journey.stage, stageLabel: t.journey.label, nextAction: t.journey.nextAction, flags: t.journey.flags,
  daysToArrival: t.journey.daysToArrival, daysSinceActivity: t.journey.daysSinceActivity,
  arrival: t.journey.arrival, end: t.journey.end, endAssumed: t.journey.endAssumed,
  sentAt: t.sentAt, viewed: t.viewed, viewCount: t.viewCount, paymentStatus: t.booking?.payment_status || null,
  closedAt: t.closedAt, closedReason: t.closedReason, paused: t.paused, pausedUntil: t.pausedUntil, createdAt: t.createdAt,
  canRemind: !t.closedAt && !!t.customer.email && manualKindFor(t) !== null,
})

// Admin: every trip with its stage worked out from the data, plus one-click actions (remind, pause, close, reopen).
export async function GET(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response
  try {
    const id = new URL(req.url).searchParams.get('id')
    if (id) {
      if (!UUID.test(id)) return NextResponse.json({ error: 'Bad id' }, { status: 400 })
      const [trips, timeline] = await Promise.all([loadTrips({ enquiryId: id }), loadTimeline(id)])
      if (!trips[0]) return NextResponse.json({ error: 'Not found' }, { status: 404 })
      return NextResponse.json({ trip: shape(trips[0]), timeline })
    }
    const trips = (await loadTrips()).map(shape)
    return NextResponse.json({ trips }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('JOURNEYS GET ERROR:', err)
    return NextResponse.json({ error: errMsg(err) }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response
  try {
    const body = await req.json()
    const id = String(body.enquiryId || '')
    if (!UUID.test(id)) return NextResponse.json({ error: 'Bad id' }, { status: 400 })
    const db = supabaseAdmin()
    const [trip] = await loadTrips({ enquiryId: id })
    if (!trip) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const ref = trip.bookingRef || trip.ref

    switch (body.action) {
      case 'remind': {
        const kind = manualKindFor(trip)
        if (!kind || trip.closedAt) return NextResponse.json({ error: 'Nothing to remind the guest about at this stage.' }, { status: 409 })
        if (!(await sendJourneyReminder(kind, trip))) return NextResponse.json({ error: 'The email could not be sent. Check the guest email address.' }, { status: 502 })
        await logJourney({ enquiryId: id, ref, kind: 'admin_reminder', actor: 'admin', detail: kind.replace('manual_', '') })
        return NextResponse.json({ success: true, kind })
      }
      case 'snooze': {
        const days = body.days === 'stop' ? 3650 : Math.max(1, Math.min(365, Math.floor(Number(body.days) || 0)))
        if (!days) return NextResponse.json({ error: 'Choose how long' }, { status: 400 })
        await db.from('enquiries').update({ reminders_paused_until: new Date(Date.now() + days * 86_400_000).toISOString() }).eq('id', id)
        await logJourney({ enquiryId: id, ref, kind: 'snoozed', actor: 'admin', detail: body.days === 'stop' ? 'Automatic reminders stopped' : `Paused for ${days} days` })
        return NextResponse.json({ success: true })
      }
      case 'resume':
        await db.from('enquiries').update({ reminders_paused_until: null }).eq('id', id)
        await logJourney({ enquiryId: id, ref, kind: 'unsnoozed', actor: 'admin' })
        return NextResponse.json({ success: true })
      case 'close': {
        const reason = String(body.reason || '')
        if (!(CLOSE_REASONS as readonly string[]).includes(reason)) return NextResponse.json({ error: 'Choose a reason' }, { status: 400 })
        await db.from('enquiries').update({ closed_at: new Date().toISOString(), closed_reason: reason }).eq('id', id)
        await logJourney({ enquiryId: id, ref, kind: 'closed', actor: 'admin', detail: reason })
        return NextResponse.json({ success: true })
      }
      case 'reopen':
        await db.from('enquiries').update({ closed_at: null, closed_reason: null }).eq('id', id)
        await logJourney({ enquiryId: id, ref, kind: 'reopened', actor: 'admin' })
        return NextResponse.json({ success: true })
      case 'note': {
        const text = String(body.text || '').trim().slice(0, 500)
        if (!text) return NextResponse.json({ error: 'Write a note first' }, { status: 400 })
        await logJourney({ enquiryId: id, ref, kind: 'note', actor: 'admin', detail: text })
        return NextResponse.json({ success: true })
      }
      default:
        return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
    }
  } catch (err) {
    console.error('JOURNEYS POST ERROR:', err)
    return NextResponse.json({ error: errMsg(err) }, { status: 500 })
  }
}

import { NextResponse } from 'next/server'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { isUuid } from '../../../../lib/html'
import { rateLimit } from '../../../../lib/rate-limit'
import { sendTripPush } from '../../../../lib/push'
import { SHARING_STATUSES, LIVE_PURGE_HOURS, parsePoint } from '../../../../lib/live-location'

const noStore = { 'Cache-Control': 'no-store' }

// Driver magic link, same credential as the rest of /api/driver: the job's random token.
// Body: { token, lat, lng, accuracy?, heading?, speed? } to share a position, or { token, stop: true } to stop sharing.
export async function POST(req: Request) {
  const limited = await rateLimit(req, 'driver-loc', 60, 60)
  if (limited) return limited
  try {
    const body = await req.json().catch(() => null)
    const token = body?.token
    if (!isUuid(token)) return NextResponse.json({ error: 'Not found' }, { status: 404, headers: noStore })
    const db = supabaseAdmin()

    const { data: job } = await db.from('supplier_bookings').select('id, job_status, quotation_id').eq('access_token', token).maybeSingle()
    if (!job) return NextResponse.json({ error: 'Not found' }, { status: 404, headers: noStore })

    if (body.stop === true) {
      await db.from('driver_locations').delete().eq('supplier_booking_id', job.id)
      return NextResponse.json({ success: true, stopped: true }, { headers: noStore })
    }

    // Sharing is only open between "Accepted" and pickup. Outside that, remove anything stored and tell the app to stop.
    if (!SHARING_STATUSES.includes(job.job_status || '')) {
      await db.from('driver_locations').delete().eq('supplier_booking_id', job.id)
      return NextResponse.json({ error: 'Sharing is not active for this job.', stop: true }, { status: 409, headers: noStore })
    }

    const point = parsePoint(body)
    if (!point) return NextResponse.json({ error: 'Invalid position' }, { status: 400, headers: noStore })

    // The first position of a trip means the driver has just set off: that is the moment worth an alert on the guest's phone.
    const { data: already } = await db.from('driver_locations').select('supplier_booking_id').eq('supplier_booking_id', job.id).maybeSingle()

    const { error } = await db.from('driver_locations').upsert({
      supplier_booking_id: job.id,
      ...point,
      recorded_at: new Date().toISOString(),
    })
    if (error) throw error

    if (!already && job.quotation_id) {
      const { data: q } = await db.from('quotations').select('booking_ref').eq('id', job.quotation_id).maybeSingle()
      if (q?.booking_ref) {
        await sendTripPush(q.booking_ref, {
          title: 'Your driver is on the way',
          body: 'Open your itinerary to see where they are.',
          url: `/portal/hub?ref=${encodeURIComponent(q.booking_ref)}`,
          tag: 'driver-on-the-way',
        })
      }
    }

    // Housekeeping: now and then remove leftovers from jobs that never stopped sharing.
    if (Math.random() < 0.05) {
      const cutoff = new Date(Date.now() - LIVE_PURGE_HOURS * 3600_000).toISOString()
      await db.from('driver_locations').delete().lt('recorded_at', cutoff)
    }
    return NextResponse.json({ success: true }, { headers: noStore })
  } catch (error) {
    console.error('DRIVER LOCATION ERROR:', error)
    return NextResponse.json({ error: 'Could not save the position' }, { status: 500, headers: noStore })
  }
}

import { NextResponse, after } from 'next/server'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { isUuid, isEmail } from '../../../../lib/html'
import { rateLimit } from '../../../../lib/rate-limit'
import { advance, describeJob } from '../../../../lib/dispatch'
import { notifyPartner, siteOrigin } from '../../../../lib/notify'

const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')

// A supplier accepts or declines. Accepting assigns the job in one database transaction. Declining immediately offers it to the next supplier.
export async function POST(req: Request) {
  const limited = await rateLimit(req, 'offer-respond', 30, 600)
  if (limited) return limited

  try {
    const b = await req.json()
    if (!isUuid(b.token) || !['accept', 'decline'].includes(b.action)) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }
    const db = supabaseAdmin()
    const driverEmail = isEmail(b.driverEmail) ? b.driverEmail : ''
    const { data, error } = await db.rpc('dispatch_respond', {
      p_token: b.token, p_action: b.action,
      p_driver_name: clip(b.driverName, 80), p_driver_phone: clip(b.driverPhone, 30),
      p_vehicle_plate: clip(b.vehiclePlate, 20), p_driver_email: driverEmail,
    })
    if (error) throw error
    const r = data as any

    if (r.error) {
      const map: Record<string, [number, string]> = {
        OFFER_NOT_FOUND: [404, 'This offer was not found.'],
        OFFER_CLOSED: [410, 'This offer has already been answered or has closed.'],
        OFFER_EXPIRED: [410, 'This offer has expired and was passed to another supplier.'],
        JOB_TAKEN: [410, 'This job has already been assigned.'],
        DRIVER_DETAILS_REQUIRED: [400, 'Please enter the driver name, driver phone and vehicle plate.'],
        BAD_ACTION: [400, 'Invalid request'],
      }
      const [status, message] = map[r.error] || [400, 'Could not process your answer.']
      if (r.error === 'OFFER_EXPIRED' && r.job_id) after(() => advance(db, r.job_id).catch((e) => console.error(e)))
      return NextResponse.json({ error: message, code: r.error }, { status })
    }

    if (r.declined) {
      after(() => advance(db, r.job_id).catch((e) => console.error('Dispatch advance failed:', e)))
      return NextResponse.json({ success: true, declined: true })
    }

    const jobLink = `${siteOrigin()}/driver/job/${r.access_token}`
    after(async () => {
      const brief = await describeJob(db, r.job_id)
      await notifyPartner(
        { email: driverEmail || null, phone: clip(b.driverPhone, 30), contact_name: clip(b.driverName, 80) },
        `Your job: ${brief?.service || 'transfer'}${brief?.date ? `, ${brief.date}` : ''}`,
        [
          `${brief?.service || 'Transfer'} on ${[brief?.date, brief?.time].filter(Boolean).join(' at ')}.`,
          `Route: ${brief?.route || 'see job card'}.`,
          'Open your job card for the client details. Press each status button as you go: Accepted, En Route, Picked Up, Completed.',
        ],
        { label: 'Open job card', url: jobLink }
      )
    })
    return NextResponse.json({ success: true, accepted: true, jobLink })
  } catch (error: any) {
    console.error('DISPATCH RESPOND ERROR:', error)
    return NextResponse.json({ error: 'Could not process your answer' }, { status: 500 })
  }
}

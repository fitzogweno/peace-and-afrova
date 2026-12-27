import type { SupabaseClient } from '@supabase/supabase-js'
import { notifyAdmin, notifyPartner, siteOrigin } from './notify'

export const VEHICLE_CLASSES = ['sedan', 'minivan', 'suv', 'luxury', 'minibus', 'coach'] as const

const AIRPORTS: Record<string, string> = {
  Mauritius: 'SSR International Airport (MRU)',
  Seychelles: 'Seychelles International Airport (SEZ)',
  Reunion: 'Roland Garros Airport (RUN)',
  Rodrigues: 'Plaine Corail Airport (RRG)',
}

const one = <T,>(v: T | T[] | null | undefined): T | undefined => (Array.isArray(v) ? v[0] : v ?? undefined)

export type JobBrief = {
  id: string
  service: string
  date: string | null
  time: string | null
  route: string
  pax: number | null
  flight: string | null
  clientFirstName: string | null
  carSeats: string | null
  price: number | null
  currency: string
}

/** Everything a supplier needs to decide, and nothing more (first name only, no contact details). */
export async function describeJob(db: SupabaseClient, jobId: string): Promise<JobBrief | null> {
  const { data: job } = await db
    .from('supplier_bookings')
    .select(`
      id, service_description, service_date, pickup_time, pax, dispatch_price, dispatch_currency,
      quotations ( bookings ( customer_name, car_seats, travel_start ), enquiries ( hotel_details, destination, arrival_flight, departure_flight ) )
    `)
    .eq('id', jobId)
    .maybeSingle()
  if (!job) return null

  const q: any = one(job.quotations)
  const booking: any = one(q?.bookings)
  const enquiry: any = one(q?.enquiries)
  const desc: string = job.service_description || 'Transfer'
  const airport = AIRPORTS[enquiry?.destination as string] || 'the airport'
  const hotel = enquiry?.hotel_details || 'client hotel (details after acceptance)'
  const departing = /depart/i.test(desc)
  const arriving = /arriv/i.test(desc)

  return {
    id: String(job.id),
    service: desc,
    date: (job.service_date || booking?.travel_start || '').toString().slice(0, 10) || null,
    time: job.pickup_time ? String(job.pickup_time).slice(0, 5) : null,
    route: departing ? `${hotel} to ${airport}` : arriving ? `${airport} to ${hotel}` : String(hotel),
    pax: job.pax ?? null,
    flight: (departing ? enquiry?.departure_flight : enquiry?.arrival_flight) || null,
    clientFirstName: booking?.customer_name ? String(booking.customer_name).split(' ')[0] : null,
    carSeats: booking?.car_seats || null,
    price: job.dispatch_price != null ? Number(job.dispatch_price) : null,
    currency: job.dispatch_currency || 'MUR',
  }
}

export const formatPrice = (b: Pick<JobBrief, 'price' | 'currency'>) =>
  b.price != null ? `${b.currency} ${b.price.toLocaleString('en-US')}` : 'price to be agreed'

export async function sendOffer(db: SupabaseClient, jobId: string, result: any) {
  const brief = await describeJob(db, jobId)
  if (!brief || !result?.partner) return
  const minutes = Math.max(1, Math.round((Date.parse(result.expires_at) - Date.now()) / 60000))
  const when = [brief.date, brief.time].filter(Boolean).join(' at ')
  await notifyPartner(
    result.partner,
    `New transfer job: ${brief.service}${brief.date ? `, ${brief.date}` : ''}`,
    [
      `${brief.service} on ${when || 'a date to be confirmed'}.`,
      `Route: ${brief.route}.${brief.pax ? ` Passengers: ${brief.pax}.` : ''}${brief.flight ? ` Flight: ${brief.flight}.` : ''}`,
      `Price: ${formatPrice(brief)}.`,
      `Please respond within ${minutes} minutes. After that the job is offered to another supplier.`,
    ],
    { label: 'View and respond', url: `${siteOrigin()}/offer/${result.token}` }
  )
}

async function alertAdmin(db: SupabaseClient, jobId: string, result: any) {
  const { data: job } = await db.from('supplier_bookings').select('dispatch_alerted_at').eq('id', jobId).maybeSingle()
  if (!job || job.dispatch_alerted_at) return
  const brief = await describeJob(db, jobId)
  const what = brief ? `${brief.service} on ${[brief.date, brief.time].filter(Boolean).join(' at ')}` : `job ${jobId}`
  const reason = result.state === 'escalated'
    ? 'No eligible transport supplier is left to offer it to.'
    : `It is still unassigned and the pickup is in about ${Math.max(0, Math.round(result.minutes_to_pickup))} minutes.`
  await notifyAdmin(`Transfer needs you: ${what}`, `${reason}\nOpen Admin > Auto-Dispatch to assign it by hand or restart it.\n${siteOrigin()}/admin/auto-dispatch`)
  await db.from('supplier_bookings').update({ dispatch_alerted_at: new Date().toISOString() }).eq('id', jobId)
}

/** Moves one job forward: expire old offers, offer the next supplier, alert you if a human is needed. */
export async function advance(db: SupabaseClient, jobId: string) {
  const { data, error } = await db.rpc('dispatch_next', { p_job: jobId })
  if (error) throw error
  const result = data as any
  if (result.state === 'offered') await sendOffer(db, jobId, result)
  const urgent = ['waiting', 'offered'].includes(result.state) && typeof result.minutes_to_pickup === 'number' && result.minutes_to_pickup < 120
  if (result.state === 'escalated' || urgent) await alertAdmin(db, jobId, result)
  return result
}

export { notifyPartner }

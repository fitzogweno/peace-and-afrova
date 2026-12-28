import { NextResponse, connection } from 'next/server'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { getPortalUser, ownedQuotationId, linkCustomerByEmail, one } from '../../../../lib/portal-auth'
import { driverUnlocked } from '../../../../lib/driver-unlock'
import { SHARING_STATUSES, LIVE_FRESH_SECONDS } from '../../../../lib/live-location'
import { guestCode } from '../../../../lib/guest-code'

// The guest sees only these columns of their next service. Cost, supplier, driver phone and internal status stay on the server.
const PASS_COLUMNS = 'id, service_description, pickup_time, driver_name, vehicle_plate'

async function nextServiceFor(db: ReturnType<typeof supabaseAdmin>, quotationId: string, travelStart: unknown) {
  const { data } = await db
    .from('supplier_bookings').select(PASS_COLUMNS)
    .eq('quotation_id', quotationId).order('pickup_time', { ascending: true }).limit(1).maybeSingle()
  if (!data) return null
  // Same rule as the itinerary: the driver is named 10 days before arrival.
  return driverUnlocked(travelStart) ? data : { ...data, driver_name: null, vehicle_plate: null }
}

/**
 * Live Arrival: the driver's latest position, only if the driver is sharing (Accepted, before pickup), the position is fresh,
 * and the same 10-day rule that names the driver has passed. Coordinates are rounded to about a metre. Nothing else is returned.
 */
async function liveFor(db: ReturnType<typeof supabaseAdmin>, serviceId: string | undefined, travelStart: unknown) {
  if (!serviceId || !driverUnlocked(travelStart)) return null
  const { data } = await db
    .from('driver_locations')
    .select('lat, lng, accuracy_m, recorded_at, supplier_bookings!inner ( job_status )')
    .eq('supplier_booking_id', serviceId).maybeSingle()
  if (!data) return null
  const status = one(data.supplier_bookings as any)?.job_status || ''
  if (!SHARING_STATUSES.includes(status)) return null
  const ageSeconds = Math.max(0, Math.round((Date.now() - Date.parse(data.recorded_at)) / 1000))
  if (!Number.isFinite(ageSeconds) || ageSeconds > LIVE_FRESH_SECONDS) return null
  return { lat: Number(data.lat.toFixed(5)), lng: Number(data.lng.toFixed(5)), accuracyM: data.accuracy_m ?? null, ageSeconds }
}

export async function GET(req: Request) {
  await connection()
  const user = await getPortalUser(req)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const params = new URL(req.url).searchParams
  const ref = (params.get('ref') || '').trim()

  const db = supabaseAdmin()
  await linkCustomerByEmail(db, user) // a guest arriving from an email link has not opened the dashboard yet
  const quotationId = await ownedQuotationId(db, user.id, ref)
  if (!quotationId) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const noStore = { 'Cache-Control': 'no-store' }

  const { data: quote } = await db
    .from('quotations').select('*, enquiries ( travel_start, customers (full_name) )').eq('id', quotationId).single()
  const { data: booking } = await db.from('bookings').select('*').eq('quotation_id', quotationId).maybeSingle()
  const travelStart = booking?.travel_start ?? one(quote?.enquiries as any)?.travel_start

  // Lightweight refresh used by the VIP pass every 30 seconds (replaces the browser-side realtime subscription).
  if (params.get('only') === 'pass') {
    const pass = booking ? await nextServiceFor(db, quotationId, travelStart) : null
    return NextResponse.json({ nextService: pass, live: await liveFor(db, pass?.id, travelStart) }, { headers: noStore })
  }

  const { data: requests } = await db
    .from('concierge_requests').select('*').eq('booking_ref', ref).order('created_at', { ascending: false })
  const nextService = booking ? await nextServiceFor(db, quotationId, travelStart) : null

  const live = await liveFor(db, nextService?.id, travelStart)

  return NextResponse.json({ quote, booking, nextService, live, requests: requests || [], guest_code: guestCode(ref) }, { headers: noStore })
}

import { NextResponse, connection } from 'next/server'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { getPortalUser, ownedQuotationId, one } from '../../../../lib/portal-auth'
import { driverUnlocked } from '../../../../lib/driver-unlock'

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

export async function GET(req: Request) {
  await connection()
  const user = await getPortalUser(req)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const params = new URL(req.url).searchParams
  const ref = (params.get('ref') || '').trim()

  const db = supabaseAdmin()
  const quotationId = await ownedQuotationId(db, user.id, ref)
  if (!quotationId) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const noStore = { 'Cache-Control': 'no-store' }

  const { data: quote } = await db
    .from('quotations').select('*, enquiries ( travel_start, customers (full_name) )').eq('id', quotationId).single()
  const { data: booking } = await db.from('bookings').select('*').eq('quotation_id', quotationId).maybeSingle()
  const travelStart = booking?.travel_start ?? one(quote?.enquiries as any)?.travel_start

  // Lightweight refresh used by the VIP pass every 30 seconds (replaces the browser-side realtime subscription).
  if (params.get('only') === 'pass') {
    return NextResponse.json({ nextService: booking ? await nextServiceFor(db, quotationId, travelStart) : null }, { headers: noStore })
  }

  const { data: requests } = await db
    .from('concierge_requests').select('*').eq('booking_ref', ref).order('created_at', { ascending: false })
  const nextService = booking ? await nextServiceFor(db, quotationId, travelStart) : null

  return NextResponse.json({ quote, booking, nextService, requests: requests || [] }, { headers: noStore })
}

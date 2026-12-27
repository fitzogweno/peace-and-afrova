import { NextResponse } from 'next/server'
import { requireAdmin } from '../../../../lib/auth-admin'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { makeRef } from '../../../../lib/refs'
import { round2 } from '../../../../lib/pricing'
import { advance, VEHICLE_CLASSES } from '../../../../lib/dispatch'

const one = <T,>(v: T | T[] | null | undefined): T | undefined => (Array.isArray(v) ? v[0] : v ?? undefined)
const mauritiusTime = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Indian/Mauritius', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))

function toHHMM(value: unknown): string | null {
  if (typeof value !== 'string') return null
  if (/^\d{2}:\d{2}/.test(value)) return value.slice(0, 5)
  const ms = Date.parse(value.replace(' ', 'T'))
  return Number.isNaN(ms) ? null : mauritiusTime(new Date(ms).toISOString())
}

// Admin presses "Auto-dispatch" on a service line. The price offered to suppliers comes from the quote's own net cost,
// the pickup time from the flight, and the job only starts once the client's deposit has been received.
export async function POST(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  try {
    const b = await req.json()
    if (!b.quotationId || !b.itemId) return NextResponse.json({ error: 'quotationId and itemId are required' }, { status: 400 })
    const vehicleClass = b.vehicleClass && (VEHICLE_CLASSES as readonly string[]).includes(b.vehicleClass) ? b.vehicleClass : null
    const db = supabaseAdmin()

    const { data: item } = await db.from('quotation_items')
      .select('id, description, pax, supplier_cost').eq('id', b.itemId).eq('quotation_id', b.quotationId).maybeSingle()
    if (!item || !item.description) return NextResponse.json({ error: 'Service line not found' }, { status: 404 })

    const { data: quotation } = await db.from('quotations')
      .select('id, travel_start, enquiries ( scheduled_arrival_at, calculated_pickup_time ), bookings ( payment_status )')
      .eq('id', b.quotationId).maybeSingle()
    if (!quotation) return NextResponse.json({ error: 'Quote not found' }, { status: 404 })

    const booking: any = one(quotation.bookings)
    if (!booking) return NextResponse.json({ error: 'This quote has no confirmed booking yet' }, { status: 409 })
    if (booking.payment_status === 'Pending' && !b.force) {
      return NextResponse.json({ error: 'The client\u2019s deposit has not been received yet. Suppliers are only engaged from client money already received.', depositRequired: true }, { status: 409 })
    }

    const price = round2((Number(item.supplier_cost) || 0) * (Number(item.pax) || 1))
    if (price <= 0) return NextResponse.json({ error: 'This service line has no net cost, so there is no price to offer.' }, { status: 400 })

    const enquiry: any = one(quotation.enquiries)
    const departing = /depart/i.test(item.description)
    let pickup = typeof b.pickupTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(b.pickupTime) ? b.pickupTime : null
    if (!pickup) pickup = departing ? toHHMM(enquiry?.calculated_pickup_time) : toHHMM(enquiry?.scheduled_arrival_at)
    if (!pickup) return NextResponse.json({ error: 'The pickup time could not be worked out from the flight.', needsPickupTime: true }, { status: 409 })

    const serviceDate = typeof b.serviceDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.serviceDate)
      ? b.serviceDate : String(quotation.travel_start || '').slice(0, 10)
    if (!serviceDate) return NextResponse.json({ error: 'No service date available' }, { status: 400 })

    const fields = {
      pickup_time: pickup, service_date: serviceDate, dispatch_status: 'pending', dispatch_price: price, dispatch_currency: 'MUR',
      vehicle_class: vehicleClass, pax: Number(item.pax) || null, dispatch_alerted_at: null,
    }
    const { data: existing } = await db.from('supplier_bookings')
      .select('id, driver_name, dispatch_status').eq('quotation_id', b.quotationId).eq('service_description', item.description).maybeSingle()

    let jobId: string
    if (existing) {
      if (existing.driver_name || existing.dispatch_status === 'assigned') {
        return NextResponse.json({ error: 'This service already has a driver assigned.' }, { status: 409 })
      }
      const { error } = await db.from('supplier_bookings').update(fields).eq('id', existing.id)
      if (error) throw error
      jobId = String(existing.id)
    } else {
      const { data: created, error } = await db.from('supplier_bookings').insert({
        quotation_id: b.quotationId, service_description: item.description, supplier_name: 'Awaiting assignment',
        confirmation_number: makeRef('JOB'), job_status: 'Pending', ...fields,
      }).select('id').single()
      if (error) throw error
      jobId = String(created.id)
    }

    const result = await advance(db, jobId)
    return NextResponse.json({ success: true, jobId, state: result.state, pickupTime: pickup, price })
  } catch (error: any) {
    console.error('DISPATCH START ERROR:', error)
    return NextResponse.json({ error: 'Could not start dispatch' }, { status: 500 })
  }
}

import { NextResponse, connection } from 'next/server'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { rateLimit } from '../../../../lib/rate-limit'
import { AIRPORT, AREAS, geocode, roadRoute, fallbackRoute } from '../../../../lib/route-estimate'

// Airport-to-stay drive estimate. Authorised by the booking or quote reference, like the other guest pages.
// Optional ?area=<key> lets a guest who has not told us their hotel pick a region to preview the drive.
export async function GET(req: Request) {
  await connection()
  const flood = await rateLimit(req, 'portal-route', 60, 600)
  if (flood) return flood
  const blocked = await rateLimit(req, 'portal-miss', 15, 3600, { peek: true })
  if (blocked) return blocked
  const url = new URL(req.url)
  const ref = (url.searchParams.get('ref') || '').trim()
  const areaKey = (url.searchParams.get('area') || '').trim()
  if (!ref || ref.length > 40 || ref.startsWith('DRAFT-')) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { data, error } = await supabaseAdmin()
    .from('quotations')
    .select('booking_ref, enquiries ( has_hotel, hotel_details, hotel_location, destination )')
    .eq('booking_ref', ref)
    .single()
  if (error || !data) {
    await rateLimit(req, 'portal-miss', 15, 3600)
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  const e: any = Array.isArray((data as any).enquiries) ? (data as any).enquiries[0] : (data as any).enquiries
  const from = { name: AIRPORT.short, lat: AIRPORT.lat, lon: AIRPORT.lon }
  const headers = { 'Cache-Control': 'private, max-age=300' }
  const dest = String(e?.destination || '')
  const areas = AREAS.map(a => ({ key: a.key, name: a.name }))

  // Not a Mauritius stay (the airport is SSR): nothing to draw.
  if (dest && !/mauritius/i.test(dest)) return NextResponse.json({ available: false, reason: 'not_mauritius' }, { headers })

  let to: ({ name: string; lat: number; lon: number }) | null = null
  let source: 'hotel' | 'area' | null = null
  const hotel = e?.has_hotel === 'yes' || (e?.hotel_details && String(e.hotel_details).trim()) ? String(e?.hotel_details || '').trim() : ''
  const area = AREAS.find(a => a.key === areaKey)
  if (area) { to = { name: area.name, lat: area.lat, lon: area.lon }; source = 'area' }
  else if (hotel) {
    const g = await geocode([hotel, e?.hotel_location].filter(Boolean).join(', '))
    if (g) { to = { name: hotel, lat: g.lat, lon: g.lon }; source = 'hotel' }
    else if (e?.hotel_location) {
      const g2 = await geocode(String(e.hotel_location))
      if (g2) { to = { name: `${hotel} (${e.hotel_location})`, lat: g2.lat, lon: g2.lon }; source = 'hotel' }
    }
  }
  if (!to) return NextResponse.json({ available: true, needs_stay: true, hotel: hotel || null, areas }, { headers })

  const route = await roadRoute(from, to).catch(() => fallbackRoute(from, to))
  return NextResponse.json({ available: true, source, route, areas }, { headers })
}

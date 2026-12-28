// Airport-to-stay route estimate. Free services only: OpenStreetMap Nominatim (place lookup) and OSRM (road route).
// Everything degrades to a straight-line estimate, so the guest always gets a figure and it is always labelled as an estimate.

export const AIRPORT = { name: 'Sir Seewoosagur Ramgoolam International Airport', short: 'SSR Airport', lat: -20.4302, lon: 57.6836 }

// Quick picks for guests who have not told us their hotel yet (approximate centres of each area).
export const AREAS: { key: string; name: string; lat: number; lon: number }[] = [
  { key: 'grand-baie', name: 'Grand Baie (North)', lat: -20.0125, lon: 57.5800 },
  { key: 'flic-en-flac', name: 'Flic en Flac (West)', lat: -20.2750, lon: 57.3650 },
  { key: 'le-morne', name: 'Le Morne (South-West)', lat: -20.4510, lon: 57.3200 },
  { key: 'belle-mare', name: 'Belle Mare (East)', lat: -20.1900, lon: 57.7700 },
  { key: 'trou-d-eau-douce', name: "Trou d'Eau Douce (East)", lat: -20.2380, lon: 57.7900 },
  { key: 'port-louis', name: 'Port Louis (Capital)', lat: -20.1609, lon: 57.5012 },
  { key: 'balaclava', name: 'Balaclava / Turtle Bay (North-West)', lat: -20.0990, lon: 57.5100 },
  { key: 'bel-ombre', name: 'Bel Ombre (South)', lat: -20.5000, lon: 57.4100 },
]

export type LatLon = { lat: number; lon: number }
export type RouteResult = {
  from: { name: string } & LatLon
  to: { name: string } & LatLon
  distance_km: number
  minutes: number
  geometry: [number, number][] // [lat, lon]
  approx: boolean // true when it is a straight-line estimate, not a road route
}

const R = 6371
export function haversineKm(a: LatLon, b: LatLon) {
  const t = (d: number) => (d * Math.PI) / 180
  const dLat = t(b.lat - a.lat), dLon = t(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

// Mauritius roads wind: about 1.35x the straight line, at roughly 40 km/h on average including towns.
export function fallbackRoute(from: RouteResult['from'], to: RouteResult['to']): RouteResult {
  const km = haversineKm(from, to) * 1.35
  return { from, to, distance_km: Math.round(km * 10) / 10, minutes: Math.max(5, Math.round((km / 40) * 60)), geometry: [[from.lat, from.lon], [to.lat, to.lon]], approx: true }
}

async function getJson(url: string, ms: number): Promise<any | null> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), ms)
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'PeaceAndAfrova/1.0 (https://peaceandafrova.com)', Accept: 'application/json' }, cache: 'no-store' })
    if (!res.ok) return null
    return await res.json()
  } catch { return null } finally { clearTimeout(timer) }
}

const cache = new Map<string, { at: number; v: any }>()
const TTL = 6 * 3600 * 1000
function memo<T>(k: string): T | undefined { const h = cache.get(k); if (h && Date.now() - h.at < TTL) return h.v as T; return undefined }
function remember(k: string, v: any) { if (cache.size > 300) cache.clear(); cache.set(k, { at: Date.now(), v }) }

export async function geocode(query: string): Promise<({ name: string } & LatLon) | null> {
  const q = query.trim().slice(0, 160)
  if (!q) return null
  const key = 'g:' + q.toLowerCase()
  const hit = memo<any>(key); if (hit !== undefined) return hit
  const base = process.env.NOMINATIM_BASE || 'https://nominatim.openstreetmap.org'
  const j = await getJson(`${base}/search?format=jsonv2&limit=1&countrycodes=mu&q=${encodeURIComponent(/mauritius/i.test(q) ? q : q + ', Mauritius')}`, 4000)
  const r = Array.isArray(j) ? j[0] : null
  const lat = r ? parseFloat(r.lat) : NaN, lon = r ? parseFloat(r.lon) : NaN
  const out = Number.isFinite(lat) && Number.isFinite(lon) ? { name: q, lat, lon } : null
  if (out) remember(key, out)
  return out
}

export async function roadRoute(from: RouteResult['from'], to: RouteResult['to']): Promise<RouteResult> {
  const key = `r:${from.lat.toFixed(4)},${from.lon.toFixed(4)}>${to.lat.toFixed(4)},${to.lon.toFixed(4)}`
  const hit = memo<RouteResult>(key); if (hit) return { ...hit, from, to }
  const base = process.env.OSRM_BASE || 'https://router.project-osrm.org'
  const j = await getJson(`${base}/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=simplified&geometries=geojson`, 5000)
  const r = j?.code === 'Ok' ? j.routes?.[0] : null
  const coords: [number, number][] | null = r?.geometry?.coordinates?.length >= 2 ? r.geometry.coordinates.map((c: number[]) => [c[1], c[0]]) : null
  if (!r || !coords || !(r.distance > 0) || !(r.duration > 0)) return fallbackRoute(from, to)
  const out: RouteResult = { from, to, distance_km: Math.round(r.distance / 100) / 10, minutes: Math.max(3, Math.round(r.duration / 60)), geometry: coords.slice(0, 400), approx: false }
  remember(key, out)
  return out
}

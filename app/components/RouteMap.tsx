"use client"

import { useEffect, useMemo, useState } from 'react'
import { Plane, MapPin, Navigation } from 'lucide-react'

type Pt = { name: string; lat: number; lon: number }
type Route = { from: Pt; to: Pt; distance_km: number; minutes: number; geometry: [number, number][]; approx: boolean }
type Area = { key: string; name: string }
type Resp = { available: boolean; needs_stay?: boolean; hotel?: string | null; source?: 'hotel' | 'area'; route?: Route; areas?: Area[] }

const fmt = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')} min` : `${Math.round(m)} min`)
const W = 640, H = 340, PAD = 44

// Equirectangular fit with the right aspect for Mauritius's latitude. Pure SVG: works offline, needs no map tiles.
function project(geo: [number, number][]) {
  const lats = geo.map(g => g[0]), lons = geo.map(g => g[1])
  const k = Math.cos(((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI / 180)
  const minX = Math.min(...lons) * k, maxX = Math.max(...lons) * k, minY = Math.min(...lats), maxY = Math.max(...lats)
  const spanX = Math.max(maxX - minX, 0.02), spanY = Math.max(maxY - minY, 0.02)
  const s = Math.min((W - PAD * 2) / spanX, (H - PAD * 2) / spanY)
  const ox = (W - spanX * s) / 2, oy = (H - spanY * s) / 2
  return (lat: number, lon: number): [number, number] => [ox + (lon * k - minX) * s, oy + (maxY - lat) * s]
}

export default function RouteMap({ bookingRef, landing }: { bookingRef: string; landing?: string | null }) {
  const [data, setData] = useState<Resp | null>(null)
  const [area, setArea] = useState('')
  const [busy, setBusy] = useState(true)
  const [offline, setOffline] = useState(false)
  const cacheKey = `pa-route-${bookingRef}-${area}`

  useEffect(() => {
    let alive = true
    setBusy(true)
    ;(async () => {
      try {
        const res = await fetch(`/api/portal/route?ref=${encodeURIComponent(bookingRef)}${area ? `&area=${encodeURIComponent(area)}` : ''}`)
        if (!res.ok) throw new Error('bad')
        const j = (await res.json()) as Resp
        if (!alive) return
        setData(j); setOffline(false)
        try { if (j.route) localStorage.setItem(cacheKey, JSON.stringify(j)) } catch { /* storage blocked */ }
      } catch {
        if (!alive) return
        try { const raw = localStorage.getItem(cacheKey); if (raw) { setData(JSON.parse(raw)); setOffline(true) } } catch { /* ignore */ }
      } finally { if (alive) setBusy(false) }
    })()
    return () => { alive = false }
  }, [bookingRef, area, cacheKey])

  const route = data?.route
  const view = useMemo(() => {
    if (!route) return null
    const p = project(route.geometry)
    const pts = route.geometry.map(([la, lo]) => p(la, lo))
    return { d: pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' '), a: p(route.from.lat, route.from.lon), b: p(route.to.lat, route.to.lon) }
  }, [route])

  if (busy && !data) return null
  if (!data || !data.available) return null

  const areas = data.areas || []
  const chooser = (
    <label className="block text-xs text-white/70">
      {data.needs_stay ? 'Where will you be staying? Pick an area to preview your drive.' : 'Preview another area'}
      <select value={area} onChange={e => setArea(e.target.value)} className="mt-1 w-full bg-[#32193A] border border-[#C9A961]/50 text-white text-sm px-3 py-2">
        <option value="">{data.needs_stay ? 'Choose an area…' : 'My stay'}</option>
        {areas.map(a => <option key={a.key} value={a.key}>{a.name}</option>)}
      </select>
    </label>
  )

  // Typical airport timings: bags and immigration, then meeting the driver. Labelled as estimates on screen.
  const OFFSET_MEET = 40
  const lo = route ? route.minutes : 0
  const hi = route ? Math.ceil(route.minutes * 1.3) : 0
  const gm = route ? {
    g: `https://www.google.com/maps/dir/?api=1&origin=${route.from.lat},${route.from.lon}&destination=${route.to.lat},${route.to.lon}&travelmode=driving`,
    w: `https://waze.com/ul?ll=${route.to.lat},${route.to.lon}&navigate=yes`,
    a: `https://maps.apple.com/?saddr=${route.from.lat},${route.from.lon}&daddr=${route.to.lat},${route.to.lon}&dirflg=d`,
  } : null

  return (
    <section className="bg-[#4B2A48] text-white mb-8 print:hidden" aria-label="Airport to stay route">
      <div className="px-5 pt-5 md:px-6 flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="text-[10px] tracking-[0.25em] uppercase text-[#C9A961] mb-1">Flight path</div>
          <div className="font-serif text-xl">{route ? `Airport to ${route.to.name}` : 'Airport to your stay'}</div>
        </div>
        {route && (
          <div className="text-right">
            <div className="font-mono text-2xl font-bold tabular-nums">{fmt(lo)}{hi > lo ? <span className="text-white/60 text-base"> to {fmt(hi)}</span> : null}</div>
            <div className="text-xs text-white/70">{route.distance_km} km by road{route.approx ? ' · rough estimate' : ''}</div>
          </div>
        )}
      </div>

      {route && view ? (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto mt-3" role="img" aria-label={`Route from the airport to ${route.to.name}, about ${fmt(lo)}`}>
            <defs>
              <pattern id="rmgrid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="#ffffff" strokeOpacity="0.07" /></pattern>
              <filter id="rmglow"><feGaussianBlur stdDeviation="3" /></filter>
            </defs>
            <rect width={W} height={H} fill="#32193A" /><rect width={W} height={H} fill="url(#rmgrid)" />
            <path d={view.d} fill="none" stroke="#C9A961" strokeWidth="7" strokeOpacity="0.45" strokeLinecap="round" strokeLinejoin="round" filter="url(#rmglow)" />
            <path id="rmpath" d={view.d} fill="none" stroke="#C9A961" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={route.approx ? '6 7' : undefined} />
            <circle r="4.5" fill="#fff"><animateMotion dur="7s" repeatCount="indefinite" rotate="auto"><mpath href="#rmpath" /></animateMotion></circle>
            <g transform={`translate(${view.a[0]} ${view.a[1]})`}><circle r="8" fill="#4B2A48" stroke="#fff" strokeWidth="2" /><text y="-14" textAnchor="middle" fontSize="12" fill="#fff">{route.from.name}</text></g>
            <g transform={`translate(${view.b[0]} ${view.b[1]})`}><circle r="8" fill="#C9A961" stroke="#fff" strokeWidth="2" /><text y="22" textAnchor="middle" fontSize="12" fill="#fff">{route.to.name.length > 34 ? route.to.name.slice(0, 33) + '…' : route.to.name}</text></g>
          </svg>

          <ol className="grid grid-cols-2 md:grid-cols-4 gap-px bg-white/10 mx-5 md:mx-6 text-xs" aria-label="Estimated timeline">
            {[
              { icon: <Plane size={14} />, t: 'Landing', s: landing ? `Scheduled ${landing}` : 'Touchdown' },
              { icon: <MapPin size={14} />, t: `About +${OFFSET_MEET} min`, s: 'Bags, immigration, meet your driver' },
              { icon: <Navigation size={14} />, t: `Drive ${fmt(lo)}${hi > lo ? ` to ${fmt(hi)}` : ''}`, s: 'Longer at rush hour' },
              { icon: <MapPin size={14} />, t: `About +${fmt(OFFSET_MEET + lo)}`, s: `Arrive at ${route.to.name.length > 22 ? 'your stay' : route.to.name}` },
            ].map((x, i) => (
              <li key={i} className="bg-[#4B2A48] p-3"><div className="flex items-center gap-1.5 text-[#C9A961] mb-1">{x.icon}<span className="font-medium">{x.t}</span></div><div className="text-white/70">{x.s}</div></li>
            ))}
          </ol>
          <div className="px-5 md:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-3 text-xs">
              <a href={gm!.g} target="_blank" rel="noopener noreferrer" className="underline text-[#C9A961]">Google Maps</a>
              <a href={gm!.w} target="_blank" rel="noopener noreferrer" className="underline text-[#C9A961]">Waze</a>
              <a href={gm!.a} target="_blank" rel="noopener noreferrer" className="underline text-[#C9A961]">Apple Maps</a>
            </div>
            <p className="text-[11px] text-white/60">Estimates only. Your driver tracks the live pickup time.{offline ? ' Saved copy, you are offline.' : ''}</p>
          </div>
          {areas.length > 0 && <div className="px-5 md:px-6 pb-5">{chooser}</div>}
        </>
      ) : (
        <div className="p-5 md:p-6 space-y-3">
          <p className="text-sm text-white/80">{data.hotel ? `We could not place “${data.hotel}” on the map yet.` : 'Tell us where you are staying and we show the road from the airport, with distance and time.'}</p>
          {areas.length > 0 && chooser}
        </div>
      )}
    </section>
  )
}

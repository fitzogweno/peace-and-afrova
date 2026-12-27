"use client"

import { useEffect, useState } from 'react'
import { Navigation, Radio } from 'lucide-react'

export type LivePosition = { lat: number; lng: number; accuracyM: number | null; ageSeconds: number }

function ageText(seconds: number) {
  if (seconds < 10) return 'just now'
  if (seconds < 60) return `${seconds} seconds ago`
  return `${Math.round(seconds / 60)} min ago`
}

/**
 * Guest view of Live Arrival. Shows nothing but a short note until the driver chooses to share.
 * No map tiles are loaded here (free, and no third party sees the guest's screen); the button opens the position in the map app.
 */
export default function LiveArrivalCard({ live, hasService }: { live: LivePosition | null; hasService: boolean }) {
  // The server says how old the position was when it answered; this keeps counting on the guest's own clock.
  const [receivedAt, setReceivedAt] = useState(() => Date.now())
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { setReceivedAt(Date.now()); setNow(Date.now()) }, [live])
  useEffect(() => {
    if (!live) return
    const t = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(t)
  }, [live])

  if (!hasService) return null

  if (!live) {
    return (
      <div className="w-full max-w-sm mx-auto mt-4 text-center text-xs text-gray-500 flex items-center justify-center gap-2">
        <Radio size={14} className="text-[#C9A961]" />
        Your driver&apos;s live location appears here when they are on the way to you.
      </div>
    )
  }

  const age = live.ageSeconds + Math.round((now - receivedAt) / 1000)
  const mapUrl = `https://www.google.com/maps?q=${live.lat},${live.lng}`

  return (
    <div className="w-full max-w-sm mx-auto mt-4 bg-white border border-[#E5DFD3] rounded-2xl shadow-lg p-5" role="status" aria-live="polite">
      <div className="flex items-center gap-3 mb-3">
        <span className="flex h-3 w-3 relative">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-3 w-3 bg-green-500"></span>
        </span>
        <div>
          <div className="font-serif text-lg text-[#1B4D3E] leading-tight">Your driver is on the way</div>
          <div className="text-xs text-gray-500">Location updated {ageText(age)}</div>
        </div>
      </div>
      <a
        href={mapUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="w-full bg-[#1B4D3E] text-white py-3 text-xs tracking-[0.2em] uppercase font-bold hover:bg-[#2A6B58] transition flex justify-center items-center gap-2"
      >
        <Navigation size={14} /> See where they are
      </a>
      <p className="text-[11px] text-gray-400 mt-3 leading-relaxed">
        Only shared while your driver is on the way to you, and removed once you are picked up.
      </p>
    </div>
  )
}

"use client"

import { useEffect, useRef, useState } from 'react'
import { Navigation, Square } from 'lucide-react'

const SEND_EVERY_MS = 8000

type Phase = 'idle' | 'starting' | 'sharing'

/**
 * Live Arrival, driver side. Nothing is sent until the driver taps Start and the phone grants permission.
 * Sending stops when the driver taps Stop, when the job is no longer open for sharing, or when this screen closes.
 */
export default function ShareLocation({ token }: { token: string }) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [message, setMessage] = useState('')
  const [lastSentAt, setLastSentAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const watchId = useRef<number | null>(null)
  const lastSent = useRef(0)
  const wakeLock = useRef<any>(null)
  const active = useRef(false)

  async function post(payload: Record<string, unknown>) {
    return fetch('/api/driver/location', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, ...payload }),
      keepalive: payload.stop === true,
    })
  }

  async function holdScreenAwake() {
    try { wakeLock.current = await (navigator as any).wakeLock?.request('screen') } catch { /* optional: not every phone supports it */ }
  }

  function endSharing(tellServer: boolean) {
    active.current = false
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current)
    watchId.current = null
    try { wakeLock.current?.release() } catch { /* already released */ }
    wakeLock.current = null
    if (tellServer) post({ stop: true }).catch(() => {})
  }

  function start() {
    setMessage('')
    if (!('geolocation' in navigator)) { setMessage('This phone or browser cannot share location.'); return }
    setPhase('starting')
    active.current = true
    lastSent.current = 0 // a restart must send its first position straight away
    holdScreenAwake()
    watchId.current = navigator.geolocation.watchPosition(
      async (pos) => {
        if (!active.current) return
        const t = Date.now()
        if (t - lastSent.current < SEND_EVERY_MS) return
        lastSent.current = t
        try {
          const res = await post({
            lat: pos.coords.latitude, lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy, heading: pos.coords.heading, speed: pos.coords.speed,
          })
          if (res.status === 409) { endSharing(false); setPhase('idle'); setMessage('Sharing has ended for this job.'); return }
          if (res.ok) { setPhase('sharing'); setLastSentAt(Date.now()); setMessage('') }
          else setMessage('Could not send your position. Still trying.')
        } catch {
          setMessage('No connection. Still trying.')
        }
      },
      (err) => {
        endSharing(false)
        setPhase('idle')
        setMessage(err.code === err.PERMISSION_DENIED
          ? 'Location permission was refused. Allow location for this page in your phone settings, then tap Start again.'
          : 'Your position is not available yet. Check that location is on and try again.')
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
    )
  }

  function stop() { endSharing(true); setPhase('idle'); setMessage('Sharing stopped.') }

  // The screen lock releases the wake lock; take it again when the driver returns to the page.
  useEffect(() => {
    const onVisible = () => { if (active.current && document.visibilityState === 'visible') holdScreenAwake() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  // Leaving the screen ends sharing.
  useEffect(() => () => { if (active.current) endSharing(true) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (phase !== 'sharing') return
    const t = setInterval(() => setNow(Date.now()), 2000)
    return () => clearInterval(t)
  }, [phase])

  const sentAgo = lastSentAt ? Math.max(0, Math.round((now - lastSentAt) / 1000)) : null

  return (
    <div className="border border-[#E5DFD3] bg-[#FAF7F0] p-4 rounded-sm">
      <div className="flex items-center gap-2 mb-2">
        <Navigation size={16} className="text-[#C9A961]" />
        <span className="text-xs uppercase tracking-widest text-gray-600 font-bold">Share live location</span>
      </div>

      {phase === 'idle' && (
        <>
          <p className="text-xs text-gray-600 leading-relaxed mb-3">
            Lets the guest see you arriving. Only the guest on this booking sees your position, only while sharing is on.
            It stops when you tap Stop or mark the guest as picked up, and your position is then deleted.
          </p>
          <button onClick={start} className="w-full bg-green-600 text-white py-3 text-xs tracking-widest uppercase font-bold hover:bg-green-700 transition flex justify-center items-center gap-2">
            <Navigation size={16} /> Start sharing
          </button>
        </>
      )}

      {phase === 'starting' && <p className="text-sm text-gray-600">Waiting for your phone&apos;s location... Allow it if asked.</p>}

      {phase === 'sharing' && (
        <>
          <div className="flex items-center gap-2 text-sm text-green-800 mb-3">
            <span className="flex h-2.5 w-2.5 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-500"></span>
            </span>
            Sharing now{sentAgo !== null ? `, last sent ${sentAgo}s ago` : ''}
          </div>
          <p className="text-[11px] text-gray-500 mb-3">Keep this page open and the screen on while driving.</p>
          <button onClick={stop} className="w-full bg-white border border-red-300 text-red-700 py-3 text-xs tracking-widest uppercase font-bold hover:bg-red-50 transition flex justify-center items-center gap-2">
            <Square size={14} /> Stop sharing
          </button>
        </>
      )}

      {message && <p className="text-xs text-orange-700 mt-3">{message}</p>}
    </div>
  )
}

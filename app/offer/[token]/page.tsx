"use client"

import { Suspense, useEffect, useState } from 'react'
import { useParams } from 'next/navigation'

type Job = {
  service: string; date: string | null; time: string | null; route: string; pax: number | null; flight: string | null
  clientFirstName: string | null; carSeats: string | null; price: number | null; currency: string
}
type OfferState = { status: string; expiresAt: string; price: number | null; currency: string }

const STORAGE_KEY = 'pa_driver_defaults'

function OfferContent() {
  const { token } = useParams<{ token: string }>()
  const [loading, setLoading] = useState(true)
  const [offer, setOffer] = useState<OfferState | null>(null)
  const [job, setJob] = useState<Job | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null)
  const [driverName, setDriverName] = useState('')
  const [driverPhone, setDriverPhone] = useState('')
  const [vehiclePlate, setVehiclePlate] = useState('')
  const [driverEmail, setDriverEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [result, setResult] = useState<{ type: 'accepted' | 'declined'; jobLink?: string } | null>(null)

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
      setDriverName(saved.driverName || ''); setDriverPhone(saved.driverPhone || '')
      setVehiclePlate(saved.vehiclePlate || ''); setDriverEmail(saved.driverEmail || '')
    } catch {}
  }, [])

  useEffect(() => {
    if (!token) return
    ;(async () => {
      try {
        const res = await fetch(`/api/dispatch/offer?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
        if (res.status === 404) { setNotFound(true) }
        else if (res.ok) { const d = await res.json(); setOffer(d.offer); setJob(d.job) }
      } catch { setNotFound(true) }
      setLoading(false)
    })()
  }, [token])

  useEffect(() => {
    if (!offer || offer.status !== 'sent') return
    const tick = () => setSecondsLeft(Math.max(0, Math.round((Date.parse(offer.expiresAt) - Date.now()) / 1000)))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [offer])

  async function respond(action: 'accept' | 'decline') {
    setMessage('')
    if (action === 'accept' && (!driverName.trim() || !driverPhone.trim() || !vehiclePlate.trim())) {
      setMessage('Please enter the driver name, driver phone and vehicle plate.')
      return
    }
    if (action === 'decline' && !confirm('Decline this job? It will be offered to another supplier.')) return
    setBusy(true)
    try {
      const res = await fetch('/api/dispatch/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, action, driverName, driverPhone, vehiclePlate, driverEmail }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.accepted) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ driverName, driverPhone, vehiclePlate, driverEmail })) } catch {}
        setResult({ type: 'accepted', jobLink: data.jobLink })
      } else if (res.ok && data.declined) {
        setResult({ type: 'declined' })
      } else {
        setMessage(data.error || 'Something went wrong. Please try again.')
        if (res.status === 410) setOffer((o) => (o ? { ...o, status: 'expired' } : o))
      }
    } catch {
      setMessage('No connection. Please check your signal and try again.')
    }
    setBusy(false)
  }

  const mmss = secondsLeft === null ? '' : `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`
  const input = 'w-full border border-[#E5DFD3] bg-white p-3 text-base focus:outline-none focus:border-[#C9A961]'
  const label = 'block text-xs tracking-widest uppercase text-[#1B4D3E] mb-1 font-medium'

  return (
    <main className="min-h-screen bg-[#F5F0E6] text-[#1A1A1A] font-sans">
      <header className="bg-[#1B4D3E] text-white px-6 py-5">
        <div className="max-w-xl mx-auto">
          <div className="text-xs tracking-[0.3em] uppercase text-[#C9A961]">Peace and Afrova</div>
          <div className="font-serif text-xl">Transfer job offer</div>
        </div>
      </header>

      <div className="max-w-xl mx-auto px-6 py-8">
        {loading && <p className="text-center text-[#4A4A4A]">Loading your offer...</p>}

        {!loading && notFound && (
          <div className="bg-white border border-[#E5DFD3] p-8 text-center">
            <h1 className="font-serif text-2xl text-[#1B4D3E] mb-3">Offer not found</h1>
            <p className="text-sm text-[#4A4A4A]">This link is not valid. Please check the message you received or contact the dispatch team.</p>
          </div>
        )}

        {!loading && offer && !result && offer.status !== 'sent' && (
          <div className="bg-white border border-[#E5DFD3] p-8 text-center">
            <h1 className="font-serif text-2xl text-[#1B4D3E] mb-3">
              {offer.status === 'accepted' ? 'You accepted this job' : offer.status === 'declined' ? 'You declined this job' : 'This offer has closed'}
            </h1>
            <p className="text-sm text-[#4A4A4A]">
              {offer.status === 'expired' ? 'The time to answer ran out, so the job was passed to another supplier. Please answer faster next time to stay at the top of the list.'
                : offer.status === 'accepted' ? 'Your driver has the job card. Thank you.'
                : 'Thank you for letting us know.'}
            </p>
          </div>
        )}

        {result?.type === 'accepted' && (
          <div className="bg-white border border-[#C9A961] p-8 text-center">
            <h1 className="font-serif text-2xl text-[#1B4D3E] mb-3">Job accepted</h1>
            <p className="text-sm text-[#4A4A4A] mb-6">Thank you. The driver will receive the job card. You can also open it here and press each status as the trip progresses.</p>
            {result.jobLink && (
              <a href={result.jobLink} className="inline-block bg-[#1B4D3E] text-white px-8 py-4 text-xs tracking-widest uppercase font-bold">Open job card</a>
            )}
          </div>
        )}
        {result?.type === 'declined' && (
          <div className="bg-white border border-[#E5DFD3] p-8 text-center">
            <h1 className="font-serif text-2xl text-[#1B4D3E] mb-3">Thank you</h1>
            <p className="text-sm text-[#4A4A4A]">The job has been passed to another supplier.</p>
          </div>
        )}

        {!loading && offer && !result && offer.status === 'sent' && job && (
          <div className="space-y-6">
            <div className="bg-white border border-[#E5DFD3] p-6">
              <div className="flex justify-between items-start gap-4 mb-5">
                <div>
                  <div className="text-xs tracking-widest uppercase text-[#3D8B8B] font-bold">{job.service}</div>
                  <div className="font-serif text-2xl text-[#1B4D3E] mt-1">{[job.date, job.time].filter(Boolean).join(' at ')}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs uppercase tracking-widest text-[#4A4A4A]">You earn</div>
                  <div className="font-serif text-2xl text-[#1B4D3E]">{offer.price != null ? `${offer.currency} ${Number(offer.price).toLocaleString('en-US')}` : 'To be agreed'}</div>
                </div>
              </div>
              <dl className="text-sm space-y-2 text-[#4A4A4A]">
                <div className="flex gap-3"><dt className="w-24 shrink-0 font-medium text-[#1A1A1A]">Route</dt><dd>{job.route}</dd></div>
                {job.pax ? <div className="flex gap-3"><dt className="w-24 shrink-0 font-medium text-[#1A1A1A]">Passengers</dt><dd>{job.pax}</dd></div> : null}
                {job.flight ? <div className="flex gap-3"><dt className="w-24 shrink-0 font-medium text-[#1A1A1A]">Flight</dt><dd>{job.flight} (we track it and move the pickup if it is late)</dd></div> : null}
                {job.carSeats ? <div className="flex gap-3"><dt className="w-24 shrink-0 font-medium text-[#1A1A1A]">Child seat</dt><dd>{job.carSeats}</dd></div> : null}
                {job.clientFirstName ? <div className="flex gap-3"><dt className="w-24 shrink-0 font-medium text-[#1A1A1A]">Guest</dt><dd>{job.clientFirstName} (full details after you accept)</dd></div> : null}
              </dl>
              {secondsLeft !== null && (
                <div className={`mt-5 text-center py-2 text-sm font-bold tracking-widest uppercase ${secondsLeft < 120 ? 'bg-red-50 text-red-700' : 'bg-[#FAF7F0] text-[#1B4D3E]'}`}>
                  Answer within {mmss}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E5DFD3] p-6 space-y-4">
              <h2 className="font-serif text-xl text-[#1B4D3E]">Driver for this job</h2>
              <div><label className={label} htmlFor="dn">Driver name *</label><input id="dn" className={input} value={driverName} onChange={(e) => setDriverName(e.target.value)} autoComplete="name" /></div>
              <div><label className={label} htmlFor="dp">Driver phone (WhatsApp) *</label><input id="dp" className={input} type="tel" value={driverPhone} onChange={(e) => setDriverPhone(e.target.value)} autoComplete="tel" placeholder="+230 5..." /></div>
              <div><label className={label} htmlFor="vp">Vehicle plate *</label><input id="vp" className={input} value={vehiclePlate} onChange={(e) => setVehiclePlate(e.target.value)} autoCapitalize="characters" /></div>
              <div><label className={label} htmlFor="de">Driver email (optional)</label><input id="de" className={input} type="email" value={driverEmail} onChange={(e) => setDriverEmail(e.target.value)} autoComplete="email" /></div>
              {message && <p className="text-sm text-red-700 bg-red-50 border border-red-200 p-3" role="alert">{message}</p>}
              <button disabled={busy} onClick={() => respond('accept')}
                className="w-full bg-[#1B4D3E] text-white py-4 text-xs tracking-[0.2em] uppercase font-bold hover:bg-[#C9A961] hover:text-[#1B4D3E] transition disabled:opacity-50">
                {busy ? 'Please wait...' : 'Accept this job'}
              </button>
              <button disabled={busy} onClick={() => respond('decline')}
                className="w-full border border-[#E5DFD3] text-[#4A4A4A] py-3 text-xs tracking-[0.2em] uppercase font-medium hover:bg-[#FAF7F0] transition disabled:opacity-50">
                Decline
              </button>
              <p className="text-xs text-[#4A4A4A] text-center">By accepting you confirm that the driver and vehicle hold the licences and insurance required for this service.</p>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}

export default function OfferPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F5F0E6] flex items-center justify-center text-[#1B4D3E] font-serif text-xl">Loading...</div>}>
      <OfferContent />
    </Suspense>
  )
}

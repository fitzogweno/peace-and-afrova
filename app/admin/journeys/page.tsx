"use client"

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { adminFetch } from '../../../lib/admin-fetch'
import { STAGES } from '../../../lib/journey'
import { formatMoney } from '../../../lib/quote-money'

type Flag = { key: string; label: string; level: 'warn' | 'alert' }
type Trip = {
  enquiryId: string; customer: { name: string; email: string; phone: string; country: string }; destination: string; partySize: number | null
  ref: string | null; bookingRef: string | null; currency: string; total: number
  stage: string; stageLabel: string; nextAction: string; flags: Flag[]
  daysToArrival: number | null; daysSinceActivity: number; arrival: string | null; end: string | null; endAssumed: boolean
  sentAt: string | null; viewed: boolean; viewCount: number; paymentStatus: string | null
  closedAt: string | null; closedReason: string | null; paused: boolean; pausedUntil: string | null; createdAt: string; canRemind: boolean
}
type Item = { at: string; kind: string; label: string; detail?: string; actor: string; source: 'log' | 'record' }

const REASONS: [string, string][] = [['completed', 'Trip completed'], ['lapsed', 'No response, lapsed'], ['declined', 'Guest declined'], ['cancelled', 'Cancelled'], ['duplicate', 'Duplicate'], ['other', 'Other']]
const stageTone: Record<string, string> = {
  enquiry: 'bg-gray-100 text-gray-700', drafting: 'bg-gray-100 text-gray-700', proposal_sent: 'bg-blue-50 text-blue-800', tailoring: 'bg-amber-100 text-amber-900',
  awaiting_deposit: 'bg-amber-50 text-amber-800', planning: 'bg-emerald-50 text-emerald-800', ready: 'bg-emerald-100 text-emerald-900',
  travelling: 'bg-[#4B2A48] text-white', finished: 'bg-purple-50 text-purple-800', closed: 'bg-gray-200 text-gray-600',
}
const ago = (d: number) => (d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`)
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Indian/Mauritius' })
const arrivalText = (t: Trip) => t.arrival === null ? '' : t.daysToArrival === null ? t.arrival : t.daysToArrival > 0 ? `${t.arrival}, in ${t.daysToArrival} day${t.daysToArrival === 1 ? '' : 's'}` : t.daysToArrival === 0 ? `${t.arrival}, today` : `${t.arrival}`

function Detail({ id, onChanged }: { id: string; onChanged: () => void }) {
  const [data, setData] = useState<{ trip: Trip; timeline: Item[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [reason, setReason] = useState('completed')
  const [text, setText] = useState('')

  const load = useCallback(async () => {
    const res = await adminFetch(`/api/admin/journeys?id=${id}`)
    if (res.ok) setData(await res.json())
  }, [id])
  useEffect(() => { load() }, [load])

  async function act(body: Record<string, unknown>, done: string) {
    setBusy(true); setMsg('')
    const res = await adminFetch('/api/admin/journeys', { method: 'POST', body: JSON.stringify({ enquiryId: id, ...body }) })
    const j = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setMsg(j.error || 'That did not work'); return }
    setText(''); await load(); onChanged(); setMsg(done)
  }
  if (!data) return <p className="p-4 text-sm text-gray-500">Loading history...</p>
  const t = data.trip
  const btn = 'border border-[#4B2A48] text-[#4B2A48] px-3 py-1.5 text-xs uppercase tracking-widest disabled:opacity-40'
  return (
    <div className="border-t border-[#E5DFD3] bg-[#FAF7F0] p-4 grid md:grid-cols-2 gap-6">
      <div>
        <h3 className="font-serif text-lg text-[#4B2A48] mb-2">History</h3>
        <ol className="space-y-2 text-sm">
          {data.timeline.slice().reverse().map((e, i) => (
            <li key={i} className="flex gap-3">
              <span className="w-28 shrink-0 text-xs text-gray-500 pt-0.5">{when(e.at)}</span>
              <span><span className="font-medium text-gray-800">{e.label}</span>{e.detail ? <span className="text-gray-600">: {e.detail}</span> : null}<span className="text-xs text-gray-400"> {e.actor === 'guest' ? 'by guest' : e.actor === 'admin' ? 'by you' : ''}</span></span>
            </li>
          ))}
          {!data.timeline.length && <li className="text-gray-500">Nothing recorded yet.</li>}
        </ol>
      </div>
      <div>
        <h3 className="font-serif text-lg text-[#4B2A48] mb-2">Details</h3>
        <dl className="text-sm text-gray-700 space-y-1 mb-4">
          <div><dt className="inline text-gray-500">Guest: </dt><dd className="inline">{t.customer.name}{t.customer.country ? `, ${t.customer.country}` : ''}</dd></div>
          {t.customer.email && <div><dt className="inline text-gray-500">Email: </dt><dd className="inline">{t.customer.email}</dd></div>}
          {t.customer.phone && <div><dt className="inline text-gray-500">Phone: </dt><dd className="inline">{t.customer.phone}</dd></div>}
          {t.arrival && <div><dt className="inline text-gray-500">Arrival: </dt><dd className="inline">{arrivalText(t)}</dd></div>}
          {t.end && (!t.endAssumed || t.paymentStatus) && <div><dt className="inline text-gray-500">Trip ends: </dt><dd className="inline">{t.end}{t.endAssumed ? ' (assumed, set it in the quote)' : ''}</dd></div>}
          {t.sentAt && <div><dt className="inline text-gray-500">Proposal: </dt><dd className="inline">sent {when(t.sentAt)}, {t.viewed ? `opened (${t.viewCount}x)` : 'not opened yet'}</dd></div>}
          {t.paused && <div className="text-amber-800">Automatic reminders are paused{t.pausedUntil && new Date(t.pausedUntil).getFullYear() > new Date().getFullYear() + 2 ? ' (stopped)' : ` until ${when(t.pausedUntil!)}`}.</div>}
          {t.closedAt && <div className="text-gray-700">Closed {when(t.closedAt)}: {REASONS.find((r) => r[0] === t.closedReason)?.[1] || t.closedReason}</div>}
        </dl>
        <p className="text-sm bg-white border border-[#E5DFD3] p-3 mb-4"><strong className="text-[#4B2A48]">Next:</strong> {t.nextAction}</p>
        <div className="flex flex-wrap gap-2 mb-3">
          {t.canRemind && <button disabled={busy} className={btn} onClick={() => confirm('Email the guest a reminder now?') && act({ action: 'remind' }, 'Reminder sent to the guest.')}>Remind now</button>}
          {!t.closedAt && !t.paused && <button disabled={busy} className={btn} onClick={() => act({ action: 'snooze', days: 7 }, 'Reminders paused for 7 days.')}>Pause 7 days</button>}
          {!t.closedAt && !t.paused && <button disabled={busy} className={btn} onClick={() => confirm('Stop all automatic reminders and auto-closing for this guest?') && act({ action: 'snooze', days: 'stop' }, 'Automatic reminders stopped.')}>Stop reminders</button>}
          {t.paused && <button disabled={busy} className={btn} onClick={() => act({ action: 'resume' }, 'Reminders resumed.')}>Resume reminders</button>}
          {t.closedAt && <button disabled={busy} className={btn} onClick={() => act({ action: 'reopen' }, 'Reopened.')}>Reopen</button>}
          <Link className={btn} href={`/admin/quote?id=${t.enquiryId}`}>Open quote</Link>
        </div>
        {!t.closedAt && (
          <div className="flex gap-2 items-center mb-3">
            <select aria-label="Reason for closing" value={reason} onChange={(e) => setReason(e.target.value)} className="border border-[#E5DFD3] bg-white px-2 py-1.5 text-sm">{REASONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <button disabled={busy} className="border border-red-300 text-red-700 px-3 py-1.5 text-xs uppercase tracking-widest disabled:opacity-40" onClick={() => confirm('Close this trip? You can reopen it later.') && act({ action: 'close', reason }, 'Closed.')}>Close trip</button>
          </div>
        )}
        <div className="flex gap-2">
          <input aria-label="Add a note" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Add a note to the history" className="flex-1 border border-[#E5DFD3] bg-white px-2 py-1.5 text-sm" />
          <button disabled={busy || !text.trim()} className={btn} onClick={() => act({ action: 'note', text }, 'Note added.')}>Add</button>
        </div>
        {msg && <p role="status" className="mt-3 text-sm text-[#4B2A48]">{msg}</p>}
      </div>
    </div>
  )
}

export default function TripsPage() {
  const [trips, setTrips] = useState<Trip[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [stage, setStage] = useState<string>('open')
  const [needsOnly, setNeedsOnly] = useState(false)
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/journeys')
      if (!res.ok) throw new Error('bad')
      setTrips((await res.json()).trips || []); setError('')
    } catch { setError('Could not load trips. Please refresh.') }
    setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])

  const counts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const t of trips) c[t.stage] = (c[t.stage] || 0) + 1
    return c
  }, [trips])
  const openCount = trips.filter((t) => t.stage !== 'closed').length
  const needsCount = trips.filter((t) => t.stage !== 'closed' && t.flags.some((f) => f.key !== 'end_assumed')).length

  // Most urgent first: red flags, then amber, then whoever has been quiet the longest.
  const urgency = (t: Trip) => t.flags.filter((f) => f.level === 'alert').length * 100 + t.flags.filter((f) => f.key !== 'end_assumed' && f.level === 'warn').length * 10
  const shown = trips.slice().sort((a, b) => urgency(b) - urgency(a) || b.daysSinceActivity - a.daysSinceActivity).filter((t) => {
    if (stage === 'open' ? t.stage === 'closed' : t.stage !== stage) return false
    if (needsOnly && !t.flags.some((f) => f.key !== 'end_assumed')) return false
    const s = q.trim().toLowerCase()
    return !s || [t.customer.name, t.customer.email, t.ref, t.bookingRef, t.destination].some((v) => (v || '').toLowerCase().includes(s))
  })

  const chip = (on: boolean) => `px-3 py-1.5 text-xs uppercase tracking-widest border ${on ? 'bg-[#140F14] text-white border-[#140F14]' : 'bg-white text-[#140F14] border-[#E3E1D9]'}`
  return (
    <div className="max-w-6xl mx-auto">
      <h1 className="font-serif text-3xl text-[#4B2A48] mb-1">Trips</h1>
      <p className="text-sm text-gray-600 mb-6">Every enquiry from first contact to the day it is closed. The stage is worked out from what has actually happened, so it is never out of date. Guests who go quiet are reminded automatically, and you get one summary email a day.</p>
      {error && <div role="alert" className="mb-4 bg-red-50 border border-red-200 text-red-800 text-sm p-3">{error}</div>}

      <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Filter by stage">
        <button className={chip(stage === 'open')} onClick={() => setStage('open')}>All open ({openCount})</button>
        {STAGES.map((s) => <button key={s.key} className={chip(stage === s.key)} onClick={() => setStage(s.key)}>{s.label} ({counts[s.key] || 0})</button>)}
      </div>
      <div className="flex flex-wrap items-center gap-4 mb-5">
        <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={needsOnly} onChange={(e) => setNeedsOnly(e.target.checked)} /> Needs attention only ({needsCount})</label>
        <input aria-label="Search trips" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, reference" className="border border-[#E5DFD3] bg-white px-3 py-1.5 text-sm w-72" />
      </div>

      {loading ? <p className="text-gray-500">Loading...</p> : !shown.length ? <p className="text-gray-500 bg-white border border-[#E5DFD3] p-6">Nothing here.</p> : (
        <ul className="space-y-3">
          {shown.map((t) => {
            const isOpen = openId === t.enquiryId
            return (
              <li key={t.enquiryId} className="bg-white border border-[#E5DFD3]" data-stage={t.stage}>
                <button className="w-full text-left p-4 flex flex-wrap gap-x-6 gap-y-2 items-start" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? null : t.enquiryId)}>
                  <div className="min-w-[200px] flex-1">
                    <div className="font-medium text-[#4B2A48]">{t.customer.name}</div>
                    <div className="text-xs text-gray-500">{t.bookingRef || t.ref || 'No proposal yet'}{t.destination ? `, ${t.destination}` : ''}{t.partySize ? `, ${t.partySize} guests` : ''}</div>
                  </div>
                  <span className={`text-xs px-2 py-1 uppercase tracking-widest ${stageTone[t.stage] || 'bg-gray-100'}`}>{t.stageLabel}</span>
                  <div className="text-xs text-gray-600 w-40">
                    {t.arrival ? <div>Arrives {arrivalText(t)}</div> : <div>No date yet</div>}
                    <div>Last activity {ago(t.daysSinceActivity)}</div>
                  </div>
                  {t.total > 0 && <div className="text-xs text-gray-600 w-28">{formatMoney(t.total, 'MUR')}{t.paymentStatus ? <div>{t.paymentStatus}</div> : null}</div>}
                  <div className="basis-full text-sm text-gray-700">{t.nextAction}</div>
                  {!!t.flags.length && (
                    <div className="basis-full flex flex-wrap gap-2">
                      {t.flags.map((f) => <span key={f.key} className={`text-xs px-2 py-0.5 border ${f.level === 'alert' ? 'bg-red-50 text-red-800 border-red-200' : 'bg-amber-50 text-amber-900 border-amber-200'}`}>{f.label}</span>)}
                    </div>
                  )}
                </button>
                {isOpen && <Detail id={t.enquiryId} onChanged={load} />}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

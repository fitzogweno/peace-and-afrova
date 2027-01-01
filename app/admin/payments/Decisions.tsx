"use client"

import { useCallback, useEffect, useState } from 'react'
import { adminFetch } from '../../../lib/admin-fetch'
import { formatMoney } from '../../../lib/quote-money'

type CQ = { daysBefore: number; rate: number; tier: string; total: number; paid: number; charge: number; refund: number; owed: number }
type Req = { id: string; bookingId: string; ref: string; kind: 'extension' | 'cancel' | 'split'; guest: string; requestedDate: string | null; note: string | null; currentDue: string | null; latest: string | null; currency: string; cancel: CQ | null }
type Over = { bookingId: string; ref: string; guest: string; due: string; daysLate: number; travelStart: string; currency: string; owed: number; latest: string; cancel: CQ | null }

const field = 'border border-[#E5DFD3] bg-white px-2 py-1.5 text-sm'
const btn = 'px-4 py-2 text-xs tracking-widest uppercase disabled:opacity-50'

function CancelBox({ bookingId, currency, requestId, start, onDone }: { bookingId: string; currency: string; requestId?: string; start: CQ | null; onDone: (m: string) => void }) {
  const [q, setQ] = useState<CQ | null>(start)
  const [override, setOverride] = useState('')
  const [resolution, setResolution] = useState<'refund' | 'credit' | 'none' | 'collect'>('refund')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const m = (n: number) => formatMoney(n, currency)

  useEffect(() => {
    let live = true
    ;(async () => {
      const res = await adminFetch('/api/admin/payment-requests', { method: 'POST', body: JSON.stringify({ action: 'cancel-preview', bookingId, chargeOverride: override === '' ? null : Number(override) }) })
      const j = await res.json().catch(() => ({}))
      if (live && res.ok) setQ(j.quote)
    })()
    return () => { live = false }
  }, [bookingId, override])

  async function go() {
    if (!q) return
    const text = `Cancel this booking?\n\nCharge ${m(q.charge)} (${Math.round(q.rate * 100)}%). Received ${m(q.paid)}.\n${q.refund > 0 ? `Refund or credit: ${m(q.refund)}.\n` : ''}${q.owed > 0 ? `Still owed by the guest: ${m(q.owed)}.\n` : ''}\nThe guest is emailed and the trip is closed. This cannot be undone.`
    if (!confirm(text)) return
    setBusy(true)
    const res = await adminFetch('/api/admin/payment-requests', { method: 'POST', body: JSON.stringify({ action: 'cancel', bookingId, requestId, confirm: true, resolution, chargeOverride: override === '' ? null : Number(override), note }) })
    const j = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return alert(j.error || 'Could not cancel')
    if (j.suppliers?.length) alert(`Cancelled. Now release these suppliers yourself:\n\n${j.suppliers.join('\n')}`)
    onDone('Booking cancelled and the guest emailed')
  }
  if (!q) return <p className="text-xs text-gray-500 mt-2">Calculating...</p>
  return (
    <div className="mt-3 border border-red-200 bg-red-50/40 p-4 text-sm">
      <div><strong>{q.tier}</strong>: {Math.round(q.rate * 100)}% of {m(q.total)} = <strong>{m(q.charge)}</strong>. Received {m(q.paid)}.
        {q.refund > 0 && <> To return: <strong>{m(q.refund)}</strong>.</>}{q.owed > 0 && <> Guest still owes: <strong>{m(q.owed)}</strong>.</>}</div>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-xs uppercase tracking-widest text-gray-500">Charge ({currency}), only to override<br /><input value={override} onChange={(e) => setOverride(e.target.value)} inputMode="decimal" placeholder="policy" className={`${field} w-32 mt-1`} /></label>
        {q.refund > 0 && <label className="text-xs uppercase tracking-widest text-gray-500">Money back<br />
          <select value={resolution} onChange={(e) => setResolution(e.target.value as any)} className={`${field} mt-1`}><option value="refund">Refund</option><option value="credit">Travel credit (12 months)</option></select></label>}
        {q.owed > 0 && <span className="text-xs text-gray-600">Balance owed will be collected by you.</span>}
        <label className="text-xs uppercase tracking-widest text-gray-500 flex-1 min-w-[12rem]">Note{override !== '' ? ' (required)' : ''}<br /><input value={note} onChange={(e) => setNote(e.target.value)} className={`${field} w-full mt-1`} /></label>
        <button disabled={busy} onClick={go} className={`${btn} bg-red-700 text-white`}>Cancel booking</button>
      </div>
    </div>
  )
}

export default function Decisions({ onChanged }: { onChanged: (m: string) => void }) {
  const [reqs, setReqs] = useState<Req[]>([])
  const [over, setOver] = useState<Over[]>([])
  const [open, setOpen] = useState<string | null>(null)
  const [dates, setDates] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/payment-requests')
      if (!res.ok) throw new Error('bad')
      const j = await res.json()
      setReqs(j.requests || []); setOver(j.overdue || []); setErr('')
    } catch { setErr('Could not load requests.') }
  }, [])
  useEffect(() => { load() }, [load])
  const done = (m: string) => { setOpen(null); load(); onChanged(m) }

  async function post(body: object, okMsg: string) {
    setBusy(true)
    const res = await adminFetch('/api/admin/payment-requests', { method: 'POST', body: JSON.stringify(body) })
    const j = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return alert(j.error || 'Could not save')
    done(okMsg)
  }

  if (!reqs.length && !over.length && !err) return null
  const card = 'bg-white border border-[#C9A961] p-5 mb-4'
  return (
    <section aria-label="Decisions">
      <h2 className="font-serif text-xl text-[#4B2A48] mt-2 mb-3">Needs your decision ({reqs.length + over.length})</h2>
      {err && <p className="text-sm text-red-700 mb-2">{err}</p>}

      {reqs.map((r) => (
        <div key={r.id} className={card}>
          <div className="flex flex-wrap justify-between gap-2">
            <div><strong>{r.guest}</strong> <span className="text-xs text-gray-500">{r.ref}</span></div>
            <div className="text-sm">{r.kind === 'extension' ? <>asks to pay the balance by <strong>{r.requestedDate}</strong> (now due {r.currentDue}, latest allowed {r.latest})</> : <strong className="text-red-700">asks to cancel</strong>}</div>
          </div>
          {r.note && <p className="text-sm text-gray-700 mt-2">&ldquo;{r.note}&rdquo;</p>}
          {r.kind === 'extension' ? (
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="text-xs uppercase tracking-widest text-gray-500">Agree date<br /><input type="date" value={dates[r.id] ?? r.requestedDate ?? ''} max={r.latest || undefined} onChange={(e) => setDates({ ...dates, [r.id]: e.target.value })} className={`${field} mt-1`} /></label>
              <label className="text-xs uppercase tracking-widest text-gray-500 flex-1 min-w-[12rem]">Note to guest (optional)<br /><input value={notes[r.id] || ''} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} className={`${field} w-full mt-1`} /></label>
              <button disabled={busy} className={`${btn} bg-[#4B2A48] text-white`} onClick={() => post({ action: 'extend', requestId: r.id, bookingId: r.bookingId, date: dates[r.id] ?? r.requestedDate, note: notes[r.id] || '' }, `${r.ref}: new date agreed and the guest emailed`)}>Approve</button>
              <button disabled={busy} className={`${btn} border border-red-300 text-red-700`} onClick={() => post({ action: 'decline', requestId: r.id, note: notes[r.id] || '' }, `${r.ref}: declined and the guest emailed`)}>Decline</button>
            </div>
          ) : (
            <>
              <div className="mt-3 flex gap-3">
                <button className={`${btn} border border-[#4B2A48] text-[#4B2A48]`} onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? 'Close' : 'Review cancellation'}</button>
                <button disabled={busy} className={`${btn} border border-gray-300 text-gray-700`} onClick={() => post({ action: 'decline', requestId: r.id, note: notes[r.id] || '' }, `${r.ref}: request closed, guest told we will be in touch`)}>Talk to guest first</button>
              </div>
              {open === r.id && <CancelBox bookingId={r.bookingId} currency={r.currency} requestId={r.id} start={r.cancel} onDone={done} />}
            </>
          )}
        </div>
      ))}

      {over.map((o) => (
        <div key={o.bookingId} className={`${card} border-red-300`}>
          <div className="flex flex-wrap justify-between gap-2">
            <div><strong>{o.guest}</strong> <span className="text-xs text-gray-500">{o.ref}</span><div className="text-xs text-red-700">Balance {o.daysLate} days late (due {o.due}). Travel {o.travelStart}.</div></div>
            <div className="text-sm text-right">Owes <strong>{formatMoney(o.owed, o.currency)}</strong></div>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="text-xs uppercase tracking-widest text-gray-500">Extend to<br /><input type="date" value={dates[o.bookingId] || ''} max={o.latest} onChange={(e) => setDates({ ...dates, [o.bookingId]: e.target.value })} className={`${field} mt-1`} /></label>
            <button disabled={busy || !dates[o.bookingId]} className={`${btn} bg-[#4B2A48] text-white`} onClick={() => post({ action: 'extend', bookingId: o.bookingId, date: dates[o.bookingId], note: '' }, `${o.ref}: new date agreed and the guest emailed`)}>Extend</button>
            <button className={`${btn} border border-red-300 text-red-700`} onClick={() => setOpen(open === o.bookingId ? null : o.bookingId)}>{open === o.bookingId ? 'Close' : 'Cancel under policy'}</button>
          </div>
          {open === o.bookingId && <CancelBox bookingId={o.bookingId} currency={o.currency} start={o.cancel} onDone={done} />}
        </div>
      ))}
    </section>
  )
}

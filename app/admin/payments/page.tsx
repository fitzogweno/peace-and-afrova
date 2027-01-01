"use client"

import { useCallback, useEffect, useState } from 'react'
import { adminFetch } from '../../../lib/admin-fetch'
import { formatMoney } from '../../../lib/quote-money'
import Decisions from './Decisions'

type Item = {
  id?: string; bookingId: string; ref: string; reference: string; type: 'Deposit' | 'Balance'; guest: string; currency: string
  expected: number | null; claimed?: number; paidOn?: string | null; bankReference?: string | null; proofUrl?: string | null; createdAt?: string; travelStart?: string | null
}
type Match = { line: number; text: string; bookingId: string; ref: string; reference: string; type: 'Deposit' | 'Balance'; guest: string; currency: string; expected: number; found: number | null; date: string | null; result: string }

const tone: Record<string, string> = { exact: 'text-green-700', over: 'text-amber-700', short: 'text-red-700', 'no-amount': 'text-gray-500', 'not-open': 'text-gray-500' }
const words: Record<string, string> = { exact: 'Matches', over: 'More than due', short: 'Short', 'no-amount': 'No amount found', 'not-open': 'Nothing due' }

function ConfirmRow({ item, onDone }: { item: Item; onDone: (msg: string) => void }) {
  const [received, setReceived] = useState(String(item.claimed ?? item.expected ?? ''))
  const [on, setOn] = useState(item.paidOn || new Date().toISOString().slice(0, 10))
  const [bankRef, setBankRef] = useState(item.bankReference || '')
  const [shortOk, setShortOk] = useState(false)
  const [busy, setBusy] = useState(false)

  async function confirm() {
    setBusy(true)
    const res = await adminFetch('/api/admin/payments', { method: 'POST', body: JSON.stringify({ action: 'confirm', bookingId: item.bookingId, type: item.type, received: Number(received), receivedOn: on, bankRef, acceptShortfall: shortOk, noticeId: item.id }) })
    const j = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return alert(j.error || 'Could not record the payment')
    if (j.outcome === 'short') alert(`Recorded. It is short: ${formatMoney(j.remaining, item.currency)} still due. The guest was emailed the exact amount.`)
    if (j.emailed === false && j.outcome !== 'already') alert('Recorded, but the email to the guest could not be sent. Please tell them yourself.')
    if (j.overpaid) alert(`Recorded. Note: ${formatMoney(j.overpaid, item.currency)} more than due arrived.`)
    onDone(`${item.ref} ${item.type.toLowerCase()} recorded`)
  }
  async function reject() {
    const note = prompt('Short note for the guest (for example: not on the statement yet, please check the reference):', 'We could not see it on our statement yet.')
    if (note === null || !item.id) return
    setBusy(true)
    const res = await adminFetch('/api/admin/payments', { method: 'POST', body: JSON.stringify({ action: 'reject', noticeId: item.id, note }) })
    setBusy(false)
    if (res.ok) onDone(`${item.ref} notice returned to the guest`)
    else alert('Could not update the notice')
  }
  const field = 'border border-[#E5DFD3] bg-white px-2 py-1.5 text-sm'
  return (
    <div className="mt-3 flex flex-wrap items-end gap-3 text-sm">
      <label className="text-xs uppercase tracking-widest text-gray-500">Arrived ({item.currency})<br /><input value={received} onChange={(e) => setReceived(e.target.value)} inputMode="decimal" className={`${field} w-32 mt-1`} /></label>
      <label className="text-xs uppercase tracking-widest text-gray-500">Date<br /><input type="date" value={on} onChange={(e) => setOn(e.target.value)} className={`${field} mt-1`} /></label>
      <label className="text-xs uppercase tracking-widest text-gray-500">Bank ref<br /><input value={bankRef} onChange={(e) => setBankRef(e.target.value)} className={`${field} w-40 mt-1`} /></label>
      <label className="flex items-center gap-2 text-xs text-gray-600"><input type="checkbox" checked={shortOk} onChange={(e) => setShortOk(e.target.checked)} /> Accept as paid in full even if short</label>
      <button disabled={busy} onClick={confirm} className="bg-[#4B2A48] text-white px-4 py-2 text-xs tracking-widest uppercase disabled:opacity-50">Confirm received</button>
      {item.id && <button disabled={busy} onClick={reject} className="border border-red-300 text-red-700 px-4 py-2 text-xs tracking-widest uppercase disabled:opacity-50">Not found</button>}
    </div>
  )
}

export default function PaymentsPage() {
  const [claims, setClaims] = useState<Item[]>([])
  const [waiting, setWaiting] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [text, setText] = useState('')
  const [matches, setMatches] = useState<Match[] | null>(null)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [working, setWorking] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/payments')
      if (!res.ok) throw new Error('bad')
      const j = await res.json()
      setClaims(j.claims || []); setWaiting(j.waiting || []); setError('')
    } catch { setError('Could not load payments. Please refresh.') }
    setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])

  async function findMatches() {
    const lines = text.split(/\r?\n/).filter((l) => l.trim())
    if (!lines.length) return
    setWorking(true)
    const res = await adminFetch('/api/admin/payments', { method: 'POST', body: JSON.stringify({ action: 'match', lines }) })
    const j = await res.json().catch(() => ({ matches: [] }))
    setWorking(false)
    const m: Match[] = j.matches || []
    setMatches(m)
    setPicked(new Set(m.filter((x) => x.result === 'exact' || x.result === 'over').map((x) => x.line)))
  }

  async function confirmPicked() {
    if (!matches) return
    setWorking(true)
    let ok = 0; const problems: string[] = []
    for (const m of matches.filter((x) => picked.has(x.line))) {
      const res = await adminFetch('/api/admin/payments', { method: 'POST', body: JSON.stringify({ action: 'confirm', bookingId: m.bookingId, type: m.type, received: m.found, receivedOn: m.date, bankRef: `Statement line ${m.line}` }) })
      const j = await res.json().catch(() => ({}))
      if (res.ok && j.outcome !== 'short') ok++
      else problems.push(`${m.ref}: ${j.error || j.outcome || 'failed'}`)
    }
    setWorking(false)
    setNote(`${ok} payment(s) confirmed and guests emailed.${problems.length ? ' Check: ' + problems.join('; ') : ''}`)
    setMatches(null); setText(''); load()
  }

  const card = 'bg-white border border-[#E5DFD3] p-5 mb-4'
  return (
    <div className="max-w-5xl mx-auto">
      <h1 className="font-serif text-3xl text-[#4B2A48] mb-1">Payments</h1>
      <p className="text-sm text-gray-600 mb-6">Check guests&apos; payment notices against the bank, or paste your statement and confirm every match in one click. Each confirmation emails the guest a receipt automatically.</p>
      {note && <div className="mb-4 bg-green-50 border border-green-200 text-green-900 text-sm p-3" role="status">{note}</div>}
      {error && <div className="mb-4 bg-red-50 border border-red-200 text-red-800 text-sm p-3" role="alert">{error}</div>}

      <Decisions onChanged={(m) => { setNote(m); load() }} />

      <section className={card} aria-label="Statement match">
        <h2 className="font-serif text-xl text-[#4B2A48] mb-2">Match a bank statement</h2>
        <p className="text-xs text-gray-600 mb-3">Paste the lines from your MCB statement (CSV or text), or choose the file. We look for our references, such as PA-2026-XXXXXXXX-DEP, and propose what each line pays. Nothing is confirmed until you press the button.</p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder="Paste statement lines here" className="w-full border border-[#E5DFD3] p-2 text-xs font-mono" />
        <div className="flex flex-wrap items-center gap-3 mt-2">
          <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()) }} className="text-xs" />
          <button disabled={working || !text.trim()} onClick={findMatches} className="bg-[#4B2A48] text-white px-4 py-2 text-xs tracking-widest uppercase disabled:opacity-50">Find matches</button>
        </div>
        {matches && (
          <div className="mt-4">
            {matches.length === 0 ? <p className="text-sm text-gray-600">No lines with our references were found.</p> : (
              <>
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs uppercase tracking-widest text-gray-500"><th className="py-1 w-8"></th><th>Guest</th><th>Pays</th><th>Found</th><th>Due</th><th>Result</th></tr></thead>
                  <tbody>
                    {matches.map((m) => (
                      <tr key={m.line} className="border-t border-[#E5DFD3]">
                        <td><input type="checkbox" aria-label={`Select ${m.ref}`} disabled={m.result === 'no-amount' || m.result === 'not-open'} checked={picked.has(m.line)} onChange={(e) => { const n = new Set(picked); e.target.checked ? n.add(m.line) : n.delete(m.line); setPicked(n) }} /></td>
                        <td className="py-2">{m.guest}<div className="text-xs text-gray-500">{m.reference}</div></td>
                        <td>{m.type}</td>
                        <td>{m.found !== null ? formatMoney(m.found, m.currency) : '-'}<div className="text-xs text-gray-500">{m.date || ''}</div></td>
                        <td>{formatMoney(m.expected, m.currency)}</td>
                        <td className={`${tone[m.result]} font-medium`}>{words[m.result]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button disabled={working || picked.size === 0} onClick={confirmPicked} className="mt-3 bg-[#C9A961] text-[#4B2A48] px-5 py-2 text-xs tracking-widest uppercase font-bold disabled:opacity-50">Confirm {picked.size} selected</button>
                <p className="text-xs text-gray-500 mt-2">Short lines are not selected. Open them below to record the exact amount and tell the guest what remains.</p>
              </>
            )}
          </div>
        )}
      </section>

      <h2 className="font-serif text-xl text-[#4B2A48] mt-8 mb-3">Guest notices to check ({claims.length})</h2>
      {loading ? <p className="text-sm text-gray-500">Loading...</p> : claims.length === 0 ? <p className="text-sm text-gray-500 mb-4">No notices waiting.</p> : claims.map((c) => (
        <div key={c.id} className={card}>
          <div className="flex flex-wrap justify-between gap-2">
            <div><strong>{c.guest}</strong> <span className="text-xs text-gray-500">{c.ref}</span><div className="text-xs text-gray-500">Look for reference <strong>{c.reference}</strong></div></div>
            <div className="text-right text-sm">{c.type}: says <strong>{formatMoney(c.claimed || 0, c.currency)}</strong>{c.expected !== null && <> (due {formatMoney(c.expected, c.currency)})</>}<div className="text-xs text-gray-500">Sent {c.paidOn || 'date not given'}{c.bankReference ? ` · bank ref ${c.bankReference}` : ''}</div></div>
          </div>
          {c.proofUrl && <a href={c.proofUrl} target="_blank" rel="noopener noreferrer" className="inline-block mt-2 text-sm underline text-[#A3502F]">Open the guest&apos;s receipt</a>}
          <ConfirmRow item={c} onDone={(m) => { setNote(m); load() }} />
        </div>
      ))}

      <h2 className="font-serif text-xl text-[#4B2A48] mt-8 mb-3">Waiting for money ({waiting.length})</h2>
      {waiting.length === 0 ? <p className="text-sm text-gray-500">Nothing outstanding.</p> : waiting.map((w) => (
        <div key={w.bookingId + w.type} className={card}>
          <div className="flex flex-wrap justify-between gap-2">
            <div><strong>{w.guest}</strong> <span className="text-xs text-gray-500">{w.ref}</span><div className="text-xs text-gray-500">Reference <strong>{w.reference}</strong>{w.travelStart ? ` · arrives ${w.travelStart}` : ''}</div></div>
            <div className="text-sm text-right">{w.type} due <strong>{formatMoney(w.expected || 0, w.currency)}</strong></div>
          </div>
          <details className="mt-2"><summary className="text-xs uppercase tracking-widest text-[#A3502F] cursor-pointer">Record a payment I found in the bank</summary><ConfirmRow item={w} onDone={(m) => { setNote(m); load() }} /></details>
        </div>
      ))}
    </div>
  )
}

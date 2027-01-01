"use client"

import { useState } from 'react'
import { CalendarClock, LifeBuoy } from 'lucide-react'
import { formatMoney } from '../../lib/quote-money'

export type HelpInfo = {
  status?: string; currency: string; active?: 'Deposit' | 'Balance' | null
  balanceDueDate?: string | null; latestDate?: string | null; today?: string
  pendingRequests?: string[]
  cancelQuote?: { charge: number; refund: number; owed: number; rate: number; tier: string; total: number; paid: number } | null
  tiers?: { minDays: number; rate: number; label: string }[]
}

const nice = (iso?: string | null) => iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : ''

/** The payment schedule, a calm way to ask for more time, and the cancellation terms with a request button. Requests go to a person. */
export default function PaymentHelp({ bookingRef, info, onChanged }: { bookingRef: string; info: HelpInfo; onChanged: () => void }) {
  const [mode, setMode] = useState<null | 'extension' | 'cancel'>(null)
  const [date, setDate] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState('')
  const pending = info.pendingRequests || []
  const cur = info.currency
  const canExtend = info.status === 'Partially Paid'

  async function send(e: React.FormEvent) {
    e.preventDefault()
    setErr(''); setBusy(true)
    try {
      const res = await fetch('/api/portal/payment-request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: bookingRef, kind: mode, date, note }) })
      const j = await res.json().catch(() => ({}))
      if (res.ok) { setDone(mode === 'cancel' ? 'We have your request. A member of our team will write to you within one working day. Nothing is cancelled until you hear from us.' : 'We have your request. A member of our team will reply within one working day, and your services stay reserved meanwhile.'); setMode(null); onChanged() }
      else setErr(j.error || 'Could not send. Please write to us and we will help.')
    } catch { setErr('No connection. Please try again.') }
    setBusy(false)
  }

  const box = 'mt-6 bg-[#FAF7F0] border border-[#E5DFD3] p-5 text-sm text-gray-700'
  return (
    <div className="mt-6">
      {info.balanceDueDate && info.status !== 'Paid' && (
        <div className={box}>
          <div className="flex items-start gap-3">
            <CalendarClock size={18} className="text-[#A3502F] shrink-0 mt-0.5" />
            <div>
              <strong className="text-[#4B2A48]">Your payment schedule</strong>
              <p className="mt-1">{info.status === 'Pending' ? 'Deposit now to confirm your trip. ' : 'Deposit received. '}The balance is due on <strong>{nice(info.balanceDueDate)}</strong>. You can send it in one payment or in parts, and every transfer is credited to you.</p>
            </div>
          </div>
        </div>
      )}

      {done && <div className="mt-4 bg-green-50 border border-green-200 p-4 text-sm text-green-900" role="status">{done}</div>}

      {info.status !== 'Paid' && (
        <div className="mt-4 text-sm">
          <div className="flex items-start gap-3">
            <LifeBuoy size={18} className="text-[#4B2A48] shrink-0 mt-0.5" />
            <div className="text-gray-700">
              <strong className="text-[#4B2A48]">Need a hand?</strong> If a payment is difficult at the moment, tell us early and we will work it out with you.
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
                {canExtend && !pending.includes('extension') && <button type="button" className="underline text-[#A3502F]" onClick={() => { setMode('extension'); setErr(''); setDone('') }}>I need more time to pay</button>}
                {pending.includes('extension') && <span className="text-gray-600">Your request for more time is with our team.</span>}
                {!pending.includes('cancel') && <button type="button" className="underline text-gray-600" onClick={() => { setMode('cancel'); setErr(''); setDone('') }}>I would like to cancel</button>}
                {pending.includes('cancel') && <span className="text-gray-600">Your cancellation request is with our team.</span>}
              </div>
            </div>
          </div>
        </div>
      )}

      {mode && (
        <form onSubmit={send} className="mt-4 space-y-4 bg-white border border-[#E5DFD3] p-5">
          {mode === 'extension' ? (
            <>
              <p className="text-sm text-gray-700">Choose the date you can pay the balance by. We must pay our suppliers before you travel, so the latest date we can offer is <strong>{nice(info.latestDate)}</strong>.</p>
              <label className="block text-xs tracking-widest uppercase text-[#4B2A48]">New date
                <input type="date" required value={date} min={info.balanceDueDate ? new Date(Date.parse(info.balanceDueDate) + 86_400_000).toISOString().slice(0, 10) : undefined} max={info.latestDate || undefined} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full border border-[#E5DFD3] bg-white px-3 py-2 text-sm normal-case tracking-normal" />
              </label>
            </>
          ) : (
            <div className="text-sm text-gray-700">
              <p>We are sorry your plans may change. Under the terms you accepted, a share of the trip total applies, based on how close to arrival you cancel:</p>
              <ul className="mt-2 list-disc pl-5 space-y-0.5">
                {(info.tiers || []).map((t) => <li key={t.label}>{t.label}: <strong>{Math.round(t.rate * 100)}%</strong> of the trip total</li>)}
              </ul>
              {info.cancelQuote && (
                <p className="mt-3 bg-[#FAF7F0] border border-[#E5DFD3] p-3">If you cancelled today: charge <strong>{formatMoney(info.cancelQuote.charge, cur)}</strong>; you have paid {formatMoney(info.cancelQuote.paid, cur)}.
                  {info.cancelQuote.refund > 0 ? <> About <strong>{formatMoney(info.cancelQuote.refund, cur)}</strong> would come back to you.</> : null}
                  {info.cancelQuote.owed > 0 ? <> A remaining <strong>{formatMoney(info.cancelQuote.owed, cur)}</strong> would apply.</> : null}</p>
              )}
              <p className="mt-3">Sending this does not cancel anything. A member of our team will write to you to talk it through first.</p>
            </div>
          )}
          <label className="block text-xs tracking-widest uppercase text-[#4B2A48]">{mode === 'cancel' ? 'Anything you would like us to know (optional)' : 'A word on the situation (optional)'}
            <textarea value={note} maxLength={600} rows={3} onChange={(e) => setNote(e.target.value)} className="mt-1 w-full border border-[#E5DFD3] bg-white px-3 py-2 text-sm normal-case tracking-normal" />
          </label>
          {err && <p className="text-sm text-red-700" role="alert">{err}</p>}
          <div className="flex gap-3">
            <button disabled={busy} className="flex-1 bg-[#4B2A48] text-white px-6 py-3 text-sm tracking-widest uppercase hover:bg-[#6B3F68] transition disabled:opacity-50">{busy ? 'Sending...' : mode === 'cancel' ? 'Send cancellation request' : 'Send request'}</button>
            <button type="button" onClick={() => setMode(null)} className="px-6 py-3 text-sm border border-[#4B2A48] text-[#4B2A48]">Back</button>
          </div>
        </form>
      )}
    </div>
  )
}

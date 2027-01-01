"use client"

import { useEffect, useState } from 'react'
import { Copy, Check, Upload, ShieldCheck } from 'lucide-react'
import { BANK } from '../../lib/bank-details'
import { formatMoney } from '../../lib/quote-money'
import PaymentHelp, { type HelpInfo } from './PaymentHelp'

type Side = { expected: number; received: number; remaining: number; paid: boolean; noticePending: boolean; reference: string }
type Status = { hasBooking: boolean; currency?: string; status?: string; active?: 'Deposit' | 'Balance' | null; deposit?: Side; balance?: Side; travelStart?: string | null; cancelled?: boolean } & Partial<HelpInfo>

function CopyRow({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false)
  return (
    <li className="flex items-center justify-between gap-3 py-1.5">
      <span><span className="text-gray-500">{label}: </span><strong className="break-all">{value}</strong></span>
      <button type="button" aria-label={`Copy ${label}`} onClick={async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500) } catch { /* clipboard blocked */ } }} className="shrink-0 text-[#A3502F] hover:text-[#4B2A48] p-1">
        {done ? <Check size={16} /> : <Copy size={16} />}
      </button>
    </li>
  )
}

/** Where to pay, exactly what to send, and an "I have paid" notice with optional proof. Shows nothing until the guest has accepted. */
export default function PaymentPanel({ bookingRef }: { bookingRef: string }) {
  const [st, setSt] = useState<Status | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [sent, setSent] = useState(false)
  const [amount, setAmount] = useState('')
  const [paidOn, setPaidOn] = useState('')
  const [bankRef, setBankRef] = useState('')
  const [file, setFile] = useState<File | null>(null)

  async function load() {
    try {
      const res = await fetch(`/api/portal/payment-notice?ref=${encodeURIComponent(bookingRef)}`, { cache: 'no-store' })
      if (res.ok) setSt(await res.json())
    } catch { /* offline: show nothing rather than something wrong */ }
  }
  useEffect(() => { load() }, [bookingRef]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!st || !st.hasBooking || !st.currency) return null
  const cur = st.currency
  const type = st.active
  const side = type === 'Deposit' ? st.deposit : type === 'Balance' ? st.balance : null

  if (st.cancelled) {
    return (
      <section id="pay" className="mt-8 bg-[#FAF7F0] border border-[#E5DFD3] p-5 text-sm text-gray-800" aria-label="Payment">
        <strong>This booking has been cancelled.</strong> We have emailed you the details. If anything looks wrong, please write to us and we will look at it the same day.
      </section>
    )
  }

  if (!type || !side) {
    return (
      <section id="pay" className="mt-8 bg-green-50 border border-green-200 p-5 text-sm text-green-900 flex items-start gap-3" aria-label="Payment">
        <ShieldCheck className="text-green-600 shrink-0" size={22} />
        <div><strong>Fully paid. Thank you.</strong> Received {formatMoney((st.deposit?.received || 0) + (st.balance?.received || 0), cur)}. Your itinerary has everything you need.</div>
      </section>
    )
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr(''); setBusy(true)
    try {
      const f = new FormData()
      f.set('ref', bookingRef); f.set('type', type!); f.set('amount', amount || String(side!.remaining))
      if (paidOn) f.set('paidOn', paidOn)
      if (bankRef) f.set('bankReference', bankRef)
      if (file) f.set('proof', file)
      const res = await fetch('/api/portal/payment-notice', { method: 'POST', body: f })
      const j = await res.json().catch(() => ({}))
      if (res.ok) { setSent(true); setOpen(false); load() } else setErr(j.error || 'Could not send. Please try again.')
    } catch { setErr('No connection. Please try again.') }
    setBusy(false)
  }

  const label = type === 'Deposit' ? 'Deposit due now' : 'Final balance'
  return (
    <section id="pay" className="mt-8 bg-white border border-[#C9A961] p-6 md:p-8 shadow-sm" aria-label="Payment">
      <div className="text-xs tracking-[0.2em] uppercase text-[#A3502F] mb-1">{label}</div>
      <div className="font-serif text-3xl text-[#4B2A48]">{formatMoney(side.remaining, cur)}</div>
      {side.received > 0 && <p className="text-xs text-gray-600 mt-1">Already received: {formatMoney(side.received, cur)}</p>}

      <h4 className="text-xs tracking-widest uppercase text-[#4B2A48] mt-6 mb-2 font-medium">Bank transfer details</h4>
      <ul className="text-sm text-gray-700 bg-[#FAF7F0] px-4 py-2 divide-y divide-[#E5DFD3]">
        <CopyRow label="Bank" value={BANK.bank} />
        <CopyRow label="Account name" value={BANK.accountName} />
        <CopyRow label="Account no" value={BANK.accountNo} />
        <CopyRow label="SWIFT / BIC" value={BANK.swift} />
        <CopyRow label="Account currency" value={BANK.accountCurrency} />
        <CopyRow label="Payment reference" value={side.reference} />
      </ul>
      <p className="text-xs text-gray-600 mt-3">Please put the payment reference exactly as shown so we can match your transfer. When you send from abroad, choose <strong>OUR</strong> charges so the full amount arrives.</p>

      {side.noticePending || sent ? (
        <div className="mt-5 bg-blue-50 border border-blue-200 p-4 text-sm text-blue-900" role="status">
          <strong>We received your payment notice.</strong> We confirm within one business day and email you straight away. International transfers can take two to three working days.
        </div>
      ) : !open ? (
        <button type="button" onClick={() => { setOpen(true); setAmount(String(side.remaining)) }} className="mt-5 w-full bg-[#4B2A48] text-white px-8 py-4 text-sm tracking-widest uppercase hover:bg-[#6B3F68] transition">I have paid</button>
      ) : (
        <form onSubmit={submit} className="mt-5 space-y-4 bg-[#FAF7F0] border border-[#E5DFD3] p-5">
          <p className="text-sm text-gray-700">Tell us about your transfer so we can find it fast. Only the amount is required.</p>
          <label className="block text-xs tracking-widest uppercase text-[#4B2A48]">Amount you sent ({cur})
            <input required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 w-full border border-[#E5DFD3] bg-white px-3 py-2 text-sm normal-case tracking-normal" />
          </label>
          <label className="block text-xs tracking-widest uppercase text-[#4B2A48]">Date sent
            <input type="date" value={paidOn} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setPaidOn(e.target.value)} className="mt-1 w-full border border-[#E5DFD3] bg-white px-3 py-2 text-sm normal-case tracking-normal" />
          </label>
          <label className="block text-xs tracking-widest uppercase text-[#4B2A48]">Your bank&apos;s transfer reference (optional)
            <input value={bankRef} maxLength={80} onChange={(e) => setBankRef(e.target.value)} className="mt-1 w-full border border-[#E5DFD3] bg-white px-3 py-2 text-sm normal-case tracking-normal" />
          </label>
          <label className="block text-xs tracking-widest uppercase text-[#4B2A48]">Transfer receipt (optional)
            <span className="mt-1 flex items-center gap-2 border border-dashed border-[#C9A961] bg-white px-3 py-3 text-sm normal-case tracking-normal text-gray-700 cursor-pointer"><Upload size={16} />{file ? file.name : 'Photo or PDF, up to 4 MB'}
              <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </span>
          </label>
          {err && <p className="text-sm text-red-700" role="alert">{err}</p>}
          <div className="flex gap-3">
            <button disabled={busy} className="flex-1 bg-[#4B2A48] text-white px-6 py-3 text-sm tracking-widest uppercase hover:bg-[#6B3F68] transition disabled:opacity-50">{busy ? 'Sending...' : 'Send notice'}</button>
            <button type="button" onClick={() => setOpen(false)} className="px-6 py-3 text-sm border border-[#4B2A48] text-[#4B2A48]">Cancel</button>
          </div>
        </form>
      )}
      <PaymentHelp bookingRef={bookingRef} info={{ ...(st as any), currency: cur }} onChanged={load} />
    </section>
  )
}

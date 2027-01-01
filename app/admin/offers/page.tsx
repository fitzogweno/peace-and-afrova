"use client"

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '../../utils/supabase'
import { adminFetch } from '../../../lib/admin-fetch'

type Camp = { id: string; subject: string; recipients: number; delivered: number; status: string; created_at: string }

export default function AdminOffers() {
  const router = useRouter()
  const [stats, setStats] = useState<{ subscribed: number; unsubscribed: number; campaigns: Camp[] } | null>(null)
  const [f, setF] = useState({ subject: '', heading: '', body: '', buttonLabel: 'See the offer', buttonUrl: 'https://peaceandafrova.com/bespoke' })
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [armed, setArmed] = useState(false)

  async function load() {
    const res = await adminFetch('/api/admin/offers')
    if (res.ok) setStats(await res.json())
  }
  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.push('/admin/login'); return }
      load()
    })()
  }, [router])

  async function act(action: 'test' | 'send') {
    setBusy(true); setMsg('')
    const res = await adminFetch('/api/admin/offers', { method: 'POST', body: JSON.stringify({ action, confirm: action === 'send', ...f }) })
    const j = await res.json().catch(() => ({}))
    setBusy(false); setArmed(false)
    if (!res.ok) { setMsg(j.error || 'Something went wrong'); return }
    setMsg(action === 'test' ? `Test sent to ${j.sentTo}. Check your inbox.` : `Sent to ${j.delivered} of ${j.recipients} subscribers.`)
    if (action === 'send') { setF({ ...f, subject: '', heading: '', body: '' }); load() }
  }

  const input = 'w-full border border-[#E5DFD3] bg-white px-3 py-2 text-sm focus:outline-none focus:border-[#C9A961]'
  const label = 'block text-xs tracking-widest uppercase text-[#4B2A48] mb-1 font-medium'
  const ready = f.subject.trim() && f.heading.trim() && f.body.trim().length >= 20

  return (
    <div className="max-w-5xl mx-auto">
      <h1 className="font-serif text-4xl text-[#4B2A48] mb-2">Offers</h1>
      <p className="text-sm text-gray-500 mb-8">Email offers and travel ideas to guests who ticked the box when they created their portal account, or switched it on later. Each email carries their own unsubscribe link.</p>

      <div className="grid grid-cols-2 gap-4 mb-8">
        <div className="bg-white border border-[#E5DFD3] p-5"><div className="text-3xl font-serif text-[#4B2A48]">{stats?.subscribed ?? '…'}</div><div className="text-xs uppercase tracking-widest text-gray-500">Subscribed</div></div>
        <div className="bg-white border border-[#E5DFD3] p-5"><div className="text-3xl font-serif text-gray-400">{stats?.unsubscribed ?? '…'}</div><div className="text-xs uppercase tracking-widest text-gray-500">Unsubscribed</div></div>
      </div>

      <div className="bg-white border border-[#E5DFD3] p-6 space-y-4 mb-8">
        <div><label className={label}>Subject line</label><input className={input} value={f.subject} maxLength={150} onChange={(e) => setF({ ...f, subject: e.target.value })} placeholder="A private offer for your next Indian Ocean escape" /></div>
        <div><label className={label}>Heading inside the email</label><input className={input} value={f.heading} maxLength={120} onChange={(e) => setF({ ...f, heading: e.target.value })} /></div>
        <div><label className={label}>Message (leave a blank line between paragraphs)</label><textarea className={input + ' h-44'} value={f.body} maxLength={5000} onChange={(e) => setF({ ...f, body: e.target.value })} /></div>
        <div className="grid md:grid-cols-2 gap-4">
          <div><label className={label}>Button text</label><input className={input} value={f.buttonLabel} maxLength={40} onChange={(e) => setF({ ...f, buttonLabel: e.target.value })} /></div>
          <div><label className={label}>Button link (peaceandafrova.com only)</label><input className={input} value={f.buttonUrl} onChange={(e) => setF({ ...f, buttonUrl: e.target.value })} /></div>
        </div>
        {msg && <div className="text-sm bg-[#4B2A48]/10 text-[#4B2A48] p-3 border border-[#4B2A48]/20">{msg}</div>}
        <div className="flex flex-wrap gap-3 pt-2">
          <button disabled={busy || !ready} onClick={() => act('test')} className="border border-[#4B2A48] text-[#4B2A48] px-6 py-3 text-xs tracking-widest uppercase hover:bg-[#4B2A48] hover:text-white transition disabled:opacity-40">Send me a test</button>
          {!armed ? (
            <button disabled={busy || !ready || !stats?.subscribed} onClick={() => setArmed(true)} className="bg-[#4B2A48] text-white px-6 py-3 text-xs tracking-widest uppercase hover:bg-[#C9A961] hover:text-[#4B2A48] transition disabled:opacity-40">Send to {stats?.subscribed ?? 0} subscribers</button>
          ) : (
            <button disabled={busy} onClick={() => act('send')} className="bg-[#A3502F] text-white px-6 py-3 text-xs tracking-widest uppercase disabled:opacity-40">{busy ? 'Sending…' : `Confirm: email ${stats?.subscribed} people now`}</button>
          )}
        </div>
        <p className="text-[11px] text-gray-400">Always send yourself a test first. A real send cannot be undone, and only one can go out every 10 minutes.</p>
      </div>

      <h2 className="font-serif text-2xl text-[#4B2A48] mb-3">Sent so far</h2>
      <div className="bg-white border border-[#E5DFD3] divide-y divide-[#E5DFD3]">
        {(stats?.campaigns || []).length === 0 && <p className="p-5 text-sm text-gray-500">Nothing sent yet.</p>}
        {(stats?.campaigns || []).map((c) => (
          <div key={c.id} className="p-4 flex justify-between text-sm"><span className="text-[#4B2A48]">{c.subject}</span><span className="text-gray-500">{c.delivered}/{c.recipients} · {c.status} · {new Date(c.created_at).toLocaleDateString('en-GB')}</span></div>
        ))}
      </div>
    </div>
  )
}

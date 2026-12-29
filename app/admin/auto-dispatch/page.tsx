"use client"

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../utils/supabase'
import { adminFetch } from '../../../lib/admin-fetch'
import { LATE_GRACE_MINUTES } from '../../../lib/pricing'
import { RefreshCw, Zap } from 'lucide-react'

const CLASSES = ['sedan', 'minivan', 'suv', 'luxury', 'minibus', 'coach']

const STATUS_STYLE: Record<string, string> = {
  pending: 'bg-blue-100 text-blue-700',
  offered: 'bg-amber-100 text-amber-800',
  assigned: 'bg-green-100 text-green-700',
  escalated: 'bg-red-100 text-red-700',
  cancelled: 'bg-gray-100 text-gray-500',
}
const STATUS_TEXT: Record<string, string> = {
  pending: 'Starting', offered: 'Waiting for reply', assigned: 'Assigned', escalated: 'Needs you', cancelled: 'Stopped',
}

export default function AutoDispatchPage() {
  const [partners, setPartners] = useState<any[]>([])
  const [jobs, setJobs] = useState<any[]>([])
  const [offers, setOffers] = useState<any[]>([])
  const [stats, setStats] = useState<Record<string, { jobs: number; onTime: number; offered: number; accepted: number }>>({})
  const [drafts, setDrafts] = useState<Record<string, { enabled: boolean; expiry: string; classes: string[] }>>({})
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [now, setNow] = useState(0)
  const [today, setToday] = useState('')

  const load = useCallback(async () => {
    const { data: pData } = await supabase
      .from('partners')
      .select('id, company_name, contact_name, phone, email, status, dispatch_enabled, compliance_expires_at, vehicle_classes')
      .eq('partner_type', 'transport').order('company_name')
    const { data: jData } = await supabase
      .from('supplier_bookings')
      .select('id, service_description, service_date, pickup_time, dispatch_status, dispatch_price, dispatch_currency, driver_name, supplier_name, vehicle_class, pax')
      .not('dispatch_status', 'is', null).order('created_at', { ascending: false }).limit(60)
    const ids = (jData || []).map((j: any) => String(j.id))
    const { data: oData } = ids.length
      ? await supabase.from('dispatch_offers').select('id, job_id, partner_id, status, rank, sent_at, expires_at').in('job_id', ids).order('sent_at', { ascending: true })
      : { data: [] as any[] }
    const { data: history } = await supabase.from('supplier_bookings').select('partner_id, job_status, driver_minutes_late').not('partner_id', 'is', null)
    const { data: allOffers } = await supabase.from('dispatch_offers').select('partner_id, status')

    const s: Record<string, { jobs: number; onTime: number; offered: number; accepted: number }> = {}
    for (const h of history || []) {
      if (!['Picked Up', 'Completed'].includes(h.job_status)) continue
      const k = String(h.partner_id); const row = (s[k] ||= { jobs: 0, onTime: 0, offered: 0, accepted: 0 })
      row.jobs += 1; if ((h.driver_minutes_late || 0) <= LATE_GRACE_MINUTES) row.onTime += 1
    }
    for (const o of allOffers || []) {
      if (!['accepted', 'declined', 'expired'].includes(o.status)) continue
      const row = (s[String(o.partner_id)] ||= { jobs: 0, onTime: 0, offered: 0, accepted: 0 })
      row.offered += 1; if (o.status === 'accepted') row.accepted += 1
    }

    setPartners(pData || []); setJobs(jData || []); setOffers(oData || []); setStats(s)
    setDrafts((prev) => {
      const next = { ...prev }
      for (const p of pData || []) {
        if (!next[p.id]) next[p.id] = { enabled: !!p.dispatch_enabled, expiry: p.compliance_expires_at || '', classes: p.vehicle_classes || [] }
      }
      return next
    })
    setLoading(false)
  }, [])

  useEffect(() => {
    setToday(new Date().toISOString().slice(0, 10))
    setNow(Date.now())
    load()
    const id = setInterval(() => { setNow(Date.now()); load() }, 20000)
    return () => clearInterval(id)
  }, [load])

  async function act(jobId: string, action: 'run' | 'restart' | 'cancel') {
    if (action === 'cancel' && !confirm('Stop automatic dispatch for this job? You can then book a supplier by hand.')) return
    setBusyId(jobId)
    const res = await adminFetch('/api/dispatch/admin', { method: 'POST', body: JSON.stringify({ action, jobId }) })
    if (!res.ok) { const { error } = await res.json().catch(() => ({ error: 'Action failed' })); alert(error) }
    await load(); setBusyId(null)
  }

  async function saveSupplier(partnerId: string) {
    const d = drafts[partnerId]; if (!d) return
    setBusyId(partnerId)
    const res = await adminFetch('/api/dispatch/admin', {
      method: 'POST',
      body: JSON.stringify({ action: 'supplier', partnerId, dispatchEnabled: d.enabled, complianceExpiresAt: d.expiry || null, vehicleClasses: d.classes }),
    })
    if (!res.ok) { const { error } = await res.json().catch(() => ({ error: 'Could not save' })); alert(error) }
    await load(); setBusyId(null)
  }

  async function runNow() {
    setBusyId('all')
    const res = await adminFetch('/api/cron/dispatch')
    if (!res.ok) alert('Could not run dispatch')
    await load(); setBusyId(null)
  }

  const partnerName = (id: string) => partners.find((p) => String(p.id) === String(id))?.company_name || 'Supplier'
  const eligibility = (p: any, d?: { enabled: boolean; expiry: string }) => {
    if (p.status !== 'active') return { ok: false, text: 'Partner not active' }
    if (!d?.enabled) return { ok: false, text: 'Auto-dispatch off' }
    if (!d.expiry) return { ok: false, text: 'Add papers expiry date' }
    if (today && d.expiry < today) return { ok: false, text: 'Papers expired' }
    return { ok: true, text: 'Ready' }
  }

  const counts = {
    waiting: jobs.filter((j) => ['pending', 'offered'].includes(j.dispatch_status)).length,
    needs: jobs.filter((j) => j.dispatch_status === 'escalated').length,
    assigned: jobs.filter((j) => j.dispatch_status === 'assigned').length,
  }
  const input = 'border border-[#E5DFD3] p-2 text-sm focus:outline-none focus:border-[#C9A961] bg-white'

  return (
    <div className="p-6 md:p-12">
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-4 mb-8">
        <div>
          <h1 className="font-serif text-4xl text-[#4B2A48] flex items-center gap-3"><Zap className="text-[#C9A961]" size={28} /> Auto-Dispatch</h1>
          <p className="text-sm text-gray-500 mt-1">Transfers are offered to your best-ranked licensed supplier, then the next, until one accepts.</p>
        </div>
        <button onClick={runNow} disabled={busyId === 'all'} className="flex items-center gap-2 bg-[#4B2A48] text-white px-5 py-3 text-xs tracking-widest uppercase font-bold hover:bg-[#C9A961] hover:text-[#4B2A48] transition disabled:opacity-50">
          <RefreshCw size={14} className={busyId === 'all' ? 'animate-spin' : ''} /> Run now
        </button>
      </div>

      <div className="grid grid-cols-3 gap-4 mb-10">
        {[{ n: counts.waiting, t: 'In progress', c: 'text-amber-700' }, { n: counts.needs, t: 'Need you', c: 'text-red-700' }, { n: counts.assigned, t: 'Assigned', c: 'text-green-700' }].map((c) => (
          <div key={c.t} className="bg-white border border-[#E5DFD3] p-5 text-center">
            <div className={`font-serif text-3xl ${c.c}`}>{c.n}</div>
            <div className="text-xs tracking-widest uppercase text-gray-500 mt-1">{c.t}</div>
          </div>
        ))}
      </div>

      <h2 className="font-serif text-2xl text-[#4B2A48] mb-4">Jobs</h2>
      <div className="bg-white border border-[#E5DFD3] overflow-x-auto mb-12">
        {loading ? <p className="p-8 text-center text-gray-500">Loading...</p> : jobs.length === 0 ? (
          <p className="p-8 text-center text-gray-500">No jobs yet. Open Operations & Bookings and press Auto-dispatch on a transfer line.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead><tr className="bg-[#FAF7F0] border-b border-[#E5DFD3] text-xs tracking-widest uppercase text-[#A3502F]">
              <th className="p-4 font-medium">Service</th><th className="p-4 font-medium">When</th><th className="p-4 font-medium">Offer</th><th className="p-4 font-medium">Status</th><th className="p-4 font-medium">Now</th><th className="p-4 font-medium">Actions</th>
            </tr></thead>
            <tbody>
              {jobs.map((j) => {
                const jo = offers.filter((o) => String(o.job_id) === String(j.id))
                const open = jo.find((o) => o.status === 'sent')
                const minsLeft = open && now ? Math.round((Date.parse(open.expires_at) - now) / 60000) : null
                return (
                  <tr key={j.id} className="border-b border-[#E5DFD3] align-top">
                    <td className="p-4"><div className="font-medium text-[#4B2A48]">{j.service_description}</div><div className="text-xs text-gray-400">{[j.vehicle_class, j.pax ? `${j.pax} pax` : ''].filter(Boolean).join(' · ')}</div></td>
                    <td className="p-4">{String(j.service_date || '').slice(0, 10)}<div className="text-xs text-gray-500">{j.pickup_time ? String(j.pickup_time).slice(0, 5) : ''}</div></td>
                    <td className="p-4">{j.dispatch_price != null ? `${j.dispatch_currency || 'MUR'} ${Number(j.dispatch_price).toLocaleString()}` : ''}</td>
                    <td className="p-4"><span className={`text-[10px] font-bold uppercase tracking-widest px-2 py-1 rounded-sm ${STATUS_STYLE[j.dispatch_status] || 'bg-gray-100 text-gray-500'}`}>{STATUS_TEXT[j.dispatch_status] || j.dispatch_status}</span></td>
                    <td className="p-4 text-xs">
                      {j.dispatch_status === 'assigned' ? <div><div className="font-medium text-[#4B2A48]">{j.supplier_name}</div><div className="text-gray-500">{j.driver_name}</div></div>
                        : open ? <div><div className="font-medium">{partnerName(open.partner_id)}</div><div className={minsLeft !== null && minsLeft < 3 ? 'text-red-600' : 'text-gray-500'}>{minsLeft !== null ? (minsLeft > 0 ? `answers within ${minsLeft} min` : 'time is up, next on the next run') : ''}</div></div>
                        : j.dispatch_status === 'escalated' ? <span className="text-red-600">Nobody left to ask. Enable more suppliers or book by hand.</span> : ''}
                      {jo.filter((o) => ['declined', 'expired'].includes(o.status)).length > 0 && (
                        <div className="mt-1 text-gray-400">{jo.filter((o) => ['declined', 'expired'].includes(o.status)).map((o) => `${partnerName(o.partner_id)} (${o.status})`).join(', ')}</div>
                      )}
                    </td>
                    <td className="p-4">
                      <div className="flex gap-2 flex-wrap">
                        {['pending', 'offered'].includes(j.dispatch_status) && <>
                          <button disabled={busyId === j.id} onClick={() => act(String(j.id), 'run')} className="text-xs border border-[#4B2A48] text-[#4B2A48] px-3 py-1 hover:bg-[#4B2A48] hover:text-white transition">Nudge</button>
                          <button disabled={busyId === j.id} onClick={() => act(String(j.id), 'cancel')} className="text-xs border border-gray-300 text-gray-600 px-3 py-1 hover:bg-gray-100 transition">Stop</button>
                        </>}
                        {['escalated', 'cancelled'].includes(j.dispatch_status) && (
                          <button disabled={busyId === j.id} onClick={() => act(String(j.id), 'restart')} className="text-xs bg-[#C9A961] text-[#4B2A48] font-bold px-3 py-1 hover:bg-[#b09552] transition">Restart</button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      <h2 className="font-serif text-2xl text-[#4B2A48] mb-2">Transport suppliers</h2>
      <p className="text-sm text-gray-500 mb-4">A supplier is only offered jobs when auto-dispatch is on and the earliest expiry of their licence, insurance and vehicle papers is after the pickup date. Add partners of type transport in B2B Partners.</p>
      <div className="bg-white border border-[#E5DFD3] overflow-x-auto">
        {partners.length === 0 ? <p className="p-8 text-center text-gray-500">No transport partners yet.</p> : (
          <table className="w-full text-left text-sm">
            <thead><tr className="bg-[#FAF7F0] border-b border-[#E5DFD3] text-xs tracking-widest uppercase text-[#A3502F]">
              <th className="p-4 font-medium">Supplier</th><th className="p-4 font-medium">Record</th><th className="p-4 font-medium">Auto-dispatch</th><th className="p-4 font-medium">Papers valid until</th><th className="p-4 font-medium">Vehicles (none = any)</th><th className="p-4 font-medium">State</th><th className="p-4"></th>
            </tr></thead>
            <tbody>
              {partners.map((p) => {
                const d = drafts[p.id] || { enabled: false, expiry: '', classes: [] }
                const st = stats[String(p.id)]; const el = eligibility(p, d)
                return (
                  <tr key={p.id} className="border-b border-[#E5DFD3] align-top">
                    <td className="p-4"><div className="font-medium text-[#4B2A48]">{p.company_name}</div><div className="text-xs text-gray-500">{p.contact_name} · {p.phone}</div></td>
                    <td className="p-4 text-xs text-gray-600">{st && st.jobs > 0 ? `${Math.round(100 * st.onTime / st.jobs)}% on time (${st.jobs} jobs)` : 'new'}<br />{st && st.offered > 0 ? `${Math.round(100 * st.accepted / st.offered)}% accept` : ''}</td>
                    <td className="p-4"><input type="checkbox" checked={d.enabled} onChange={(e) => setDrafts((x) => ({ ...x, [p.id]: { ...d, enabled: e.target.checked } }))} /></td>
                    <td className="p-4"><input type="date" className={input} value={d.expiry} onChange={(e) => setDrafts((x) => ({ ...x, [p.id]: { ...d, expiry: e.target.value } }))} /></td>
                    <td className="p-4"><div className="flex flex-wrap gap-2">{CLASSES.map((c) => (
                      <label key={c} className="text-xs flex items-center gap-1"><input type="checkbox" checked={d.classes.includes(c)} onChange={(e) => setDrafts((x) => ({ ...x, [p.id]: { ...d, classes: e.target.checked ? [...d.classes, c] : d.classes.filter((k) => k !== c) } }))} />{c}</label>
                    ))}</div></td>
                    <td className="p-4"><span className={`text-[10px] font-bold uppercase tracking-widest px-2 py-1 rounded-sm ${el.ok ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>{el.text}</span></td>
                    <td className="p-4"><button disabled={busyId === p.id} onClick={() => saveSupplier(p.id)} className="text-xs bg-[#4B2A48] text-white px-4 py-2 hover:bg-[#C9A961] hover:text-[#4B2A48] transition disabled:opacity-50">Save</button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

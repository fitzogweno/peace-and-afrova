"use client"

import { useEffect, useMemo, useState } from 'react'
import { Briefcase, Mail, Phone, FileText, Search } from 'lucide-react'
import { adminFetch } from '../../../lib/admin-fetch'

type App = {
  id: string; full_name: string; email: string; phone: string; cover_letter: string
  status: string; notes: string; has_cv: boolean; created_at: string; job_title: string
}
const STATUSES = ['New', 'Reviewing', 'Shortlisted', 'Interview', 'Rejected', 'Hired']
const TONE: Record<string, string> = {
  New: 'bg-orange-100 text-orange-700', Reviewing: 'bg-blue-100 text-blue-700', Shortlisted: 'bg-emerald-100 text-emerald-700',
  Interview: 'bg-purple-100 text-purple-700', Rejected: 'bg-gray-200 text-gray-600', Hired: 'bg-green-200 text-green-800',
}

export default function AdminCareers() {
  const [apps, setApps] = useState<App[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('All')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  async function load() {
    try {
      const res = await adminFetch('/api/admin/careers')
      if (!res.ok) throw new Error()
      setApps((await res.json()).applications || [])
      setError('')
    } catch { setError('Could not load applications. Please refresh.') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  async function patch(id: string, body: Record<string, unknown>) {
    setBusy(id)
    const res = await adminFetch('/api/admin/careers', { method: 'PATCH', body: JSON.stringify({ id, ...body }) })
    setBusy(null)
    if (!res.ok) { setError('Could not save that change.'); return }
    setApps((list) => list.map((a) => (a.id === id ? { ...a, ...body } as App : a)))
  }

  async function openCv(id: string) {
    setBusy(id)
    const res = await adminFetch(`/api/admin/careers/cv?id=${id}`)
    setBusy(null)
    if (!res.ok) { setError('Could not open that CV.'); return }
    const { url } = await res.json()
    window.open(url, '_blank', 'noopener')
  }

  const counts = useMemo(() => {
    const c: Record<string, number> = { All: apps.length }
    STATUSES.forEach((s) => (c[s] = apps.filter((a) => a.status === s).length))
    return c
  }, [apps])

  const shown = apps.filter((a) =>
    (filter === 'All' || a.status === filter) &&
    (!q || `${a.full_name} ${a.email} ${a.job_title}`.toLowerCase().includes(q.toLowerCase()))
  )

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <h1 className="font-serif text-4xl text-[#1B4D3E]">Careers</h1>
        <span className="bg-orange-100 text-orange-700 font-bold px-3 py-1 rounded-full text-sm">{counts.New} new</span>
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        {['All', ...STATUSES].map((s) => (
          <button key={s} onClick={() => setFilter(s)}
            className={`px-3 py-1.5 text-xs uppercase tracking-widest border transition ${filter === s ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]' : 'bg-white text-[#1B4D3E] border-[#E5DFD3] hover:border-[#C9A961]'}`}>
            {s} {counts[s] ?? 0}
          </button>
        ))}
        <div className="relative ml-auto">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or role"
            className="pl-8 pr-3 py-2 text-sm border border-[#E5DFD3] bg-white focus:outline-none focus:border-[#C9A961] w-64" />
        </div>
      </div>

      {error && <div className="bg-red-50 text-red-600 p-3 text-sm border border-red-200">{error}</div>}

      {loading ? <p>Loading applications...</p> : shown.length === 0 ? (
        <div className="bg-white p-10 text-center text-[#4A4A4A] border border-[#E5DFD3]">
          {apps.length === 0 ? 'No applications yet. They will appear here the moment someone applies.' : 'No applications match this filter.'}
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map((a) => (
            <div key={a.id} className="bg-white border border-[#E5DFD3] shadow-sm">
              <button onClick={() => setOpen(open === a.id ? null : a.id)} className="w-full text-left p-5 flex flex-wrap items-center gap-3 justify-between">
                <div>
                  <div className="font-serif text-xl text-[#1B4D3E]">{a.full_name}</div>
                  <div className="text-xs uppercase tracking-widest text-gray-500 flex items-center gap-2 mt-1">
                    <Briefcase size={12} /> {a.job_title} <span>·</span> {new Date(a.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {a.has_cv && <FileText size={16} className="text-[#C9A961]" aria-label="CV attached" />}
                  <span className={`text-xs px-2 py-1 font-bold uppercase tracking-wider ${TONE[a.status] || TONE.New}`}>{a.status}</span>
                </div>
              </button>

              {open === a.id && (
                <div className="border-t border-[#E5DFD3] p-5 space-y-4 text-sm">
                  <div className="flex flex-wrap gap-6">
                    <a href={`mailto:${a.email}`} className="flex items-center gap-2 hover:text-[#1B4D3E]"><Mail size={14} className="text-[#C9A961]" /> {a.email}</a>
                    <a href={`tel:${a.phone}`} className="flex items-center gap-2 hover:text-[#1B4D3E]"><Phone size={14} className="text-[#C9A961]" /> {a.phone}</a>
                    {a.has_cv && (
                      <button onClick={() => openCv(a.id)} disabled={busy === a.id} className="flex items-center gap-2 text-[#1B4D3E] font-medium underline disabled:opacity-50">
                        <FileText size={14} className="text-[#C9A961]" /> Open CV
                      </button>
                    )}
                  </div>
                  <div>
                    <h4 className="font-bold text-[#1B4D3E] uppercase tracking-widest text-[10px] mb-1">Cover letter</h4>
                    <p className="whitespace-pre-wrap text-[#4A4A4A] leading-relaxed">{a.cover_letter}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {STATUSES.map((s) => (
                      <button key={s} disabled={busy === a.id || a.status === s} onClick={() => patch(a.id, { status: s })}
                        className={`px-3 py-1.5 text-xs uppercase tracking-widest border transition disabled:opacity-100 ${a.status === s ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]' : 'bg-white text-[#1B4D3E] border-[#E5DFD3] hover:border-[#C9A961]'}`}>
                        {s}
                      </button>
                    ))}
                  </div>
                  <div>
                    <h4 className="font-bold text-[#1B4D3E] uppercase tracking-widest text-[10px] mb-1">Private notes</h4>
                    <textarea defaultValue={a.notes} rows={2} placeholder="Only visible to you"
                      onBlur={(e) => { if (e.target.value !== a.notes) patch(a.id, { notes: e.target.value }) }}
                      className="w-full border border-[#E5DFD3] p-2 text-sm focus:outline-none focus:border-[#C9A961]" />
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

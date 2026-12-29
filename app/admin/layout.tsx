"use client"

import { Suspense, useEffect, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../utils/supabase'
import { adminFetch } from '../../lib/admin-fetch'
import { Briefcase, Gauge, Calendar, Inbox, Navigation, Wallet, Handshake, CheckCircle, Settings, LogOut, KeyRound, Route, Search, Menu, X } from 'lucide-react'
import { NAV, GROUPS, ACCOUNT_HREF, navFor, type NavItem } from '../../lib/admin-nav'
import './admin.css'
import { TOUR_OPERATOR_ENABLED } from '../../lib/features'

function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()

  // Pages that must open without an admin session (sign-in and the password recovery steps).
  const isLogin = ['/admin/login', '/admin/forgot-password', '/admin/reset-password'].includes(pathname)
  // checking: asking the server. ok: signed in and on the admin list. denied: signed in but not an administrator.
  // error: the check itself failed (network or server), which is NOT treated as a refusal.
  const [access, setAccess] = useState<'checking' | 'ok' | 'denied' | 'error'>(isLogin ? 'ok' : 'checking')
  const [deniedEmail, setDeniedEmail] = useState('')
  const [dbAdmin, setDbAdmin] = useState<boolean | null>(true)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (isLogin) { setAccess('ok'); return }
    let active = true

    async function verify() {
      setAccess('checking')
      // The session can take a moment to be written after login, so look a few times before sending the visitor to the login page.
      let session = null
      for (let i = 0; i < 4 && !session; i++) {
        const { data } = await supabase.auth.getSession()
        session = data.session
        if (!session) await new Promise((r) => setTimeout(r, 300))
      }
      if (!active) return
      if (!session) { router.replace('/admin/login'); return }

      try {
        // One server check against ADMIN_EMAILS: the same rule every admin API route applies.
        const res = await adminFetch('/api/admin/session')
        if (!active) return
        if (res.status === 401) { await supabase.auth.signOut(); router.replace('/admin/login'); return }
        if (res.status === 403) { setDeniedEmail(session.user.email || ''); setAccess('denied'); return }
        if (!res.ok) { setAccess('error'); return }
        const body = await res.json()
        setDbAdmin(body.dbAdmin ?? null)
        setAccess('ok')
      } catch {
        if (active) setAccess('error')
      }
    }

    verify()
    return () => { active = false }
  }, [isLogin, router, attempt])

  async function handleSignOut() {
    await supabase.auth.signOut()
    router.push('/admin/login')
  }

  const current = navFor(pathname)
  // Breadcrumb: group / screen. For a tabbed entry the screen is the open tab, so "Money / Money" never appears.
  const openTab = current?.tabs?.find((t) => pathname === t.href || pathname.startsWith(t.href + '/'))
  const crumb = pathname === ACCOUNT_HREF ? 'Account and security' : (openTab && openTab.label !== current?.group ? openTab.label : current?.label) || 'Admin'
  const [menuOpen, setMenuOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [clock, setClock] = useState('')

  // Mauritius time in the top bar, like a mission clock.
  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Indian/Mauritius' }))
    tick()
    const id = setInterval(tick, 20_000)
    return () => clearInterval(id)
  }, [])

  // Keyboard: Ctrl or Cmd + K (or "/") opens the command palette. "g" then a letter jumps to a screen.
  useEffect(() => {
    if (access !== 'ok' || isLogin) return
    let armed = 0
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen((o) => !o); return }
      if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === '/') { e.preventDefault(); setPaletteOpen(true); return }
      if (e.key.toLowerCase() === 'g') { armed = Date.now(); return }
      if (armed && Date.now() - armed < 1200) {
        const hit = NAV.find((n) => n.shortcut === e.key.toLowerCase())
        armed = 0
        if (hit) { e.preventDefault(); router.push(hit.href) }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [access, isLogin, router])

  const icons: Record<NavItem['icon'], React.ReactNode> = {
    gauge: <Gauge size={16} />, route: <Route size={16} />, calendar: <Calendar size={16} />, dispatch: <Navigation size={16} />, inbox: <Inbox size={16} />,
    money: <Wallet size={16} />, partners: <Handshake size={16} />, rates: <Settings size={16} />, reviews: <CheckCircle size={16} />, careers: <Briefcase size={16} />,
  }

  if (isLogin) return <>{children}</>
  if (access === 'checking') {
    return <div className="adm adm-canvas min-h-screen flex items-center justify-center"><span className="adm-label adm-pulse">Checking access</span></div>
  }
  if (access === 'denied') {
    return (
      <div className="adm adm-canvas min-h-screen flex items-center justify-center p-6">
        <div className="bg-white border border-[#E5DFD3] p-8 max-w-md w-full text-center">
          <h1 className="text-2xl mb-3">No admin access</h1>
          <p className="text-sm text-[#4A4A4A] mb-2">{deniedEmail ? <>Signed in as <strong>{deniedEmail}</strong>. </> : null}This account is not on the administrator list.</p>
          {process.env.NODE_ENV !== 'production' && (
            <p className="text-xs text-gray-500 mb-4">Local note: add this email to ADMIN_EMAILS in .env.local (comma separated), then restart the dev server.</p>
          )}
          <button onClick={handleSignOut} className="mt-2 bg-[#140F14] text-white px-6 py-3 text-xs tracking-widest uppercase">Sign out</button>
        </div>
      </div>
    )
  }
  if (access === 'error') {
    return (
      <div className="adm adm-canvas min-h-screen flex items-center justify-center p-6">
        <div className="bg-white border border-[#E5DFD3] p-8 max-w-md w-full text-center">
          <h1 className="text-2xl mb-3">Could not check your access</h1>
          <p className="text-sm text-[#4A4A4A] mb-4">This is a connection or server problem, not a refusal. Please try again.</p>
          <button onClick={() => setAttempt((n) => n + 1)} className="bg-[#140F14] text-white px-6 py-3 text-xs tracking-widest uppercase">Try again</button>
        </div>
      </div>
    )
  }

  const linkCls = (active: boolean) => `group flex items-center gap-3 px-3 py-2 text-[13px] transition border-l-2 ${active ? 'border-[#C9A961] bg-white/[0.06] text-white' : 'border-transparent text-white/60 hover:text-white hover:bg-white/[0.04]'}`

  const sidebar = (
    <>
      <div className="px-5 pt-6 pb-5 border-b border-white/10">
        <div className="adm-label !text-[#C9A961]">Admin</div>
        <div className="flex items-center gap-2 mt-2"><img src="/brand/mark-reversed.svg" alt="" className="h-6 w-auto" /><span className="text-[15px] font-semibold tracking-tight">Peace and Afrova</span></div>
      </div>
      <button onClick={() => setPaletteOpen(true)} className="mx-4 mt-4 flex items-center gap-2 border border-white/15 px-3 py-2 text-xs text-white/60 hover:text-white hover:border-white/40 transition" aria-label="Open command palette">
        <Search size={14} /> <span className="flex-1 text-left">Search or jump to</span> <span className="adm-kbd">Ctrl K</span>
      </button>
      <nav className="flex-1 overflow-y-auto py-4" aria-label="Admin">
        {GROUPS.map((g) => (
          <div key={g} className="mb-5">
            <div className="adm-label !text-white/35 px-5 mb-1">{g}</div>
            {NAV.filter((n) => n.group === g).map((item) => (
              <Link key={item.key} href={item.href} aria-current={current?.key === item.key ? 'page' : undefined} className={linkCls(current?.key === item.key)}>
                <span className="ml-2 flex items-center gap-3">{icons[item.icon]}{item.label}</span>
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 p-4 space-y-3">
        <div className={`adm-label !text-[10px] px-2 py-1.5 border ${TOUR_OPERATOR_ENABLED ? 'border-[#C9A961]/60 !text-[#C9A961]' : 'border-white/20 !text-white/50'}`}>
          <span className={`inline-block w-1.5 h-1.5 rounded-full mr-2 align-middle ${TOUR_OPERATOR_ENABLED ? 'bg-[#C9A961] adm-pulse' : 'bg-white/40'}`} />
          Tour operator {TOUR_OPERATOR_ENABLED ? 'live' : 'off (licence pending)'}
        </div>
        <Link href={ACCOUNT_HREF} className={linkCls(pathname === ACCOUNT_HREF)}><span className="ml-2 flex items-center gap-3"><KeyRound size={16} /> Account and security</span></Link>
        <button onClick={handleSignOut} className="w-full flex items-center gap-3 px-3 py-2 text-[13px] text-white/50 hover:text-red-300 transition text-left"><span className="ml-2 flex items-center gap-3"><LogOut size={16} /> Sign out</span></button>
      </div>
    </>
  )

  return (
    <div className="adm adm-canvas min-h-screen flex font-sans">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex w-60 shrink-0 bg-[#0D090D] text-white flex-col fixed inset-y-0 left-0 print:hidden z-30">{sidebar}</aside>
      {/* Mobile drawer */}
      {menuOpen && (
        <div className="md:hidden fixed inset-0 z-40 print:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMenuOpen(false)} />
          <aside onClick={(e) => { if ((e.target as HTMLElement).closest('a')) setMenuOpen(false) }} className="absolute inset-y-0 left-0 w-72 bg-[#0D090D] text-white flex flex-col">{sidebar}</aside>
        </div>
      )}

      <div className="flex-1 md:ml-60 min-w-0 flex flex-col min-h-screen">
        {/* Top bar */}
        <header className="sticky top-0 z-20 h-12 bg-[#F7F6F2]/90 backdrop-blur border-b border-[#E3E1D9] flex items-center gap-4 px-4 md:px-10 print:hidden">
          <button className="md:hidden p-1 -ml-1" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
          <nav className="adm-label flex items-center gap-2 min-w-0" aria-label="Breadcrumb">
            <span>{current?.group || 'Admin'}</span><span aria-hidden>/</span><span className="!text-[#140F14] truncate">{crumb}</span>
          </nav>
          <div className="flex-1" />
          <span className="adm-label hidden sm:inline" title="Mauritius time">MUT <span className="adm-num !text-[#140F14] text-xs tracking-normal">{clock || '--:--'}</span></span>
          <button onClick={() => setPaletteOpen(true)} className="hidden sm:flex items-center gap-2 border border-[#E3E1D9] bg-white px-2.5 py-1 text-xs text-[#6B6F6A] hover:border-[#140F14] transition"><Search size={13} /> Jump to <span className="adm-kbd">/</span></button>
          <button onClick={() => setPaletteOpen(true)} className="sm:hidden p-1" aria-label="Search"><Search size={18} /></button>
        </header>

        <main className="flex-1 px-4 md:px-10 py-6 md:py-8">
          {dbAdmin === false && (
            <div className="mb-6 border border-amber-400 bg-amber-50 text-amber-900 text-sm p-4 print:hidden">
              <strong>Database admin list is missing your email.</strong> You can use the site, but once the database lockdown (Section 3) is applied,
              screens that read the database directly will show no data. In Supabase, run:
              <code className="block mt-2 bg-white/70 p-2 text-xs select-all">insert into public.admin_emails (email) values (&apos;your-admin-email&apos;) on conflict do nothing;</code>
            </div>
          )}
          {/* Tabs: sibling screens that used to be separate sidebar entries */}
          {current?.tabs && (
            <div role="tablist" aria-label={`${current.label} sections`} className="max-w-[80rem] mb-6 flex gap-6 border-b border-[#E3E1D9] print:hidden">
              {current.tabs.map((t) => {
                const on = pathname === t.href || pathname.startsWith(t.href + '/')
                return (
                  <Link key={t.href} href={t.href} role="tab" aria-selected={on} className={`-mb-px pb-2.5 text-[13px] border-b-2 transition ${on ? 'border-[#140F14] text-[#140F14] font-medium' : 'border-transparent text-[#6B6F6A] hover:text-[#140F14]'}`}>{t.label}</Link>
                )
              })}
            </div>
          )}
          <div className="adm-page">{children}</div>
        </main>
      </div>

      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} onSignOut={handleSignOut} />}
    </div>
  )
}

type Cmd = { label: string; hint: string; href?: string; run?: () => void; keys?: string }

function CommandPalette({ onClose, onSignOut }: { onClose: () => void; onSignOut: () => void }) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const cmds: Cmd[] = [
    ...NAV.flatMap((n) => [
      { label: n.label, hint: n.blurb, href: n.href, keys: `g ${n.shortcut}` },
      ...(n.tabs || []).slice(1).map((t) => ({ label: `${n.label}: ${t.label}`, hint: n.blurb, href: t.href })),
    ]),
    { label: 'New quote', hint: 'Open a blank quote in the builder', href: '/admin/quote' },
    { label: 'Account and security', hint: 'Password and sign-in', href: ACCOUNT_HREF },
    { label: 'Sign out', hint: 'End this session', run: onSignOut },
  ]
  const needle = q.trim().toLowerCase()
  const shown = cmds.filter((c) => !needle || (c.label + ' ' + c.hint).toLowerCase().includes(needle))
  const go = (c?: Cmd) => { if (!c) return; onClose(); if (c.run) c.run(); else if (c.href) router.push(c.href) }
  return (
    <div className="adm fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-4 print:hidden" role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative w-full max-w-lg bg-white border border-[#140F14] shadow-2xl">
        <div className="flex items-center gap-3 px-4 border-b border-[#E3E1D9]">
          <Search size={16} className="text-[#6B6F6A]" />
          <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setI(0) }} aria-label="Search screens and actions" placeholder="Jump to a screen or action"
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose()
              else if (e.key === 'ArrowDown') { e.preventDefault(); setI((n) => Math.min(n + 1, shown.length - 1)) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setI((n) => Math.max(n - 1, 0)) }
              else if (e.key === 'Enter') { e.preventDefault(); go(shown[i]) }
            }}
            className="flex-1 py-3.5 text-sm outline-none bg-transparent" />
          <button onClick={onClose} aria-label="Close" className="text-[#6B6F6A]"><X size={16} /></button>
        </div>
        <ul className="max-h-80 overflow-y-auto py-1" role="listbox">
          {shown.map((c, n) => (
            <li key={c.label} role="option" aria-selected={n === i}>
              <button onMouseEnter={() => setI(n)} onClick={() => go(c)} className={`w-full text-left px-4 py-2.5 flex items-center gap-3 ${n === i ? 'bg-[#F1F0EA]' : ''}`}>
                <span className="flex-1 min-w-0"><span className="block text-sm text-[#140F14]">{c.label}</span><span className="block text-xs text-[#6B6F6A] truncate">{c.hint}</span></span>
                {c.keys && <span className="adm-kbd">{c.keys}</span>}
              </button>
            </li>
          ))}
          {!shown.length && <li className="px-4 py-6 text-sm text-[#6B6F6A]">Nothing matches.</li>}
        </ul>
        <div className="border-t border-[#E3E1D9] px-4 py-2 adm-label flex gap-4"><span>Up Down to move</span><span>Enter to open</span><span>Esc to close</span></div>
      </div>
    </div>
  )
}

// usePathname() is runtime data, so on dynamic routes (e.g. /admin/quote/[id]) it must sit inside Suspense
// or Cache Components blocks the prerender.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="adm adm-canvas min-h-screen flex items-center justify-center"><span className="adm-label adm-pulse">Loading</span></div>}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  )
}

"use client"

import { Suspense, useEffect, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../utils/supabase'
import { adminFetch } from '../../lib/admin-fetch'
import { Briefcase, LayoutDashboard, Calendar, Map, Navigation, Wallet, Handshake, CheckCircle, Settings, Users, LogOut, Zap, KeyRound, Banknote, Route } from 'lucide-react'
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

  // The single source of truth for your sidebar links
  const menuItems = [
    { name: 'Dashboard', href: '/admin', icon: <LayoutDashboard size={18} /> },
    { name: 'Trips', href: '/admin/journeys', icon: <Route size={18} /> },
    { name: 'Service Requests', href: '/admin/requests', icon: <Map size={18} /> },
    { name: 'Operations & Bookings', href: '/admin/bookings', icon: <Calendar size={18} /> },
    { name: 'Payments', href: '/admin/payments', icon: <Banknote size={18} /> },
    { name: 'Dispatch Board', href: '/admin/dispatch', icon: <Navigation size={18} /> },
    { name: 'Auto-Dispatch', href: '/admin/auto-dispatch', icon: <Zap size={18} /> },
    { name: 'Supplier Scorecard', href: '/admin/suppliers', icon: <Users size={18} /> },
    { name: 'Finance', href: '/admin/finance', icon: <Wallet size={18} /> },
    { name: 'Manage Reviews', href: '/admin/reviews', icon: <CheckCircle size={18} /> },
    { name: 'Rate Catalog', href: '/admin/rates', icon: <Settings size={18} /> },
    { name: 'Partner Network', href: '/admin/partners', icon: <Handshake size={18} /> },
    { name: 'Careers', href: '/admin/careers', icon: <Briefcase size={18} /> },
    { name: 'Account & Security', href: '/admin/account', icon: <KeyRound size={18} /> },
  ]

  if (isLogin) return <>{children}</>
  if (access === 'checking') {
    return <div className="min-h-screen bg-[#F5F0E6] flex items-center justify-center text-[#1B4D3E] font-serif text-2xl">Checking access...</div>
  }
  if (access === 'denied') {
    return (
      <div className="min-h-screen bg-[#F5F0E6] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E5DFD3] p-8 max-w-md w-full text-center">
          <h1 className="font-serif text-2xl text-[#1B4D3E] mb-3">No admin access</h1>
          <p className="text-sm text-[#4A4A4A] mb-2">{deniedEmail ? <>Signed in as <strong>{deniedEmail}</strong>. </> : null}This account is not on the administrator list.</p>
          {process.env.NODE_ENV !== 'production' && (
            <p className="text-xs text-gray-500 mb-4">Local note: add this email to ADMIN_EMAILS in .env.local (comma separated), then restart the dev server.</p>
          )}
          <button onClick={handleSignOut} className="mt-2 bg-[#1B4D3E] text-white px-6 py-3 text-xs tracking-widest uppercase">Sign out</button>
        </div>
      </div>
    )
  }
  if (access === 'error') {
    return (
      <div className="min-h-screen bg-[#F5F0E6] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E5DFD3] p-8 max-w-md w-full text-center">
          <h1 className="font-serif text-2xl text-[#1B4D3E] mb-3">Could not check your access</h1>
          <p className="text-sm text-[#4A4A4A] mb-4">This is a connection or server problem, not a refusal. Please try again.</p>
          <button onClick={() => setAttempt((n) => n + 1)} className="bg-[#1B4D3E] text-white px-6 py-3 text-xs tracking-widest uppercase">Try again</button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#F5F0E6] flex font-sans text-[#1A1A1A]">
      
      {/* SIDEBAR - Rendered ONCE for all admin pages */}
      <aside className="w-full md:w-64 bg-[#1B4D3E] text-white p-6 flex flex-col print:hidden md:fixed md:h-screen">
        <div className="mb-12">
          <div className="text-xs tracking-[0.3em] uppercase text-[#C9A961] mb-1">Admin</div>
          <div className="font-serif text-xl">Peace and Afrova</div>
        </div>
        
        <nav className="space-y-4 flex-1 text-sm font-light tracking-wide overflow-y-auto">
          {menuItems.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link 
                key={item.name} 
                href={item.href} 
                className={`flex items-center gap-3 transition ${isActive ? 'text-[#C9A961] font-medium' : 'opacity-70 hover:opacity-100'}`}
              >
                {item.icon} {item.name}
              </Link>
            )
          })}
        </nav>
        
        <div className={`mt-8 text-[10px] tracking-widest uppercase px-3 py-2 border ${TOUR_OPERATOR_ENABLED ? 'border-[#C9A961] text-[#C9A961]' : 'border-white/30 text-white/70'}`}>
          Tour operator mode: {TOUR_OPERATOR_ENABLED ? 'ON' : 'OFF (licence pending)'}
        </div>
        <button onClick={handleSignOut} className="mt-4 flex items-center gap-2 text-xs tracking-widest uppercase opacity-70 hover:opacity-100 hover:text-red-300 text-left transition">
          <LogOut size={14} /> Sign Out
        </button>
      </aside>

      {/* MAIN CONTENT AREA */}
      <main className="flex-1 md:ml-64 p-6 md:p-12 h-screen overflow-y-auto">
        {dbAdmin === false && (
          <div className="mb-6 border border-amber-400 bg-amber-50 text-amber-900 text-sm p-4 print:hidden">
            <strong>Database admin list is missing your email.</strong> You can use the site, but once the database lockdown (Section 3) is applied,
            screens that read the database directly will show no data. In Supabase, run:
            <code className="block mt-2 bg-white/70 p-2 text-xs select-all">insert into public.admin_emails (email) values (&apos;your-admin-email&apos;) on conflict do nothing;</code>
          </div>
        )}
        {children}
      </main>
    </div>
  )
}

// usePathname() is runtime data, so on dynamic routes (e.g. /admin/quote/[id]) it must sit inside Suspense
// or Cache Components blocks the prerender.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F5F0E6] flex items-center justify-center text-[#1B4D3E] font-serif text-2xl">Loading...</div>}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  )
}
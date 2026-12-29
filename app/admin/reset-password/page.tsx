"use client"

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../../utils/supabase'
import { passwordProblem, MIN_PASSWORD_LENGTH } from '../../../lib/password-policy'

// Opened from the emailed reset link. Supabase turns the link into a short recovery session; this page only offers the form once that session exists.
export default function ResetPassword() {
  const router = useRouter()
  const [state, setState] = useState<'waiting' | 'ready' | 'invalid'>('waiting')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const hash = window.location.hash
    const fromEmailLink = hash.includes('type=recovery')
    const linkFailed = hash.includes('error=') || hash.includes('error_code=')
    if (linkFailed) { setState('invalid'); return }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session) { setEmail(session.user.email || ''); setState('ready') }
    })

    // Fallback for when the recovery event fired before this page started listening.
    const timer = setTimeout(async () => {
      const { data } = await supabase.auth.getSession()
      setState((current) => {
        if (current !== 'waiting') return current
        if (fromEmailLink && data.session) { setEmail(data.session.user.email || ''); return 'ready' }
        return 'invalid'
      })
    }, 2500)

    return () => { subscription.unsubscribe(); clearTimeout(timer) }
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    const problem = passwordProblem(password, email)
    if (problem) { setError(problem); return }
    if (password !== confirm) { setError('The two passwords do not match.'); return }
    setLoading(true)
    const { error: err } = await supabase.auth.updateUser({ password })
    if (err) { setError(err.message); setLoading(false); return }
    // End every session so the new password is the only way in, then send the person to sign in again.
    await supabase.auth.signOut({ scope: 'global' })
    router.replace('/admin/login?reset=1')
  }

  return (
    <main className="min-h-screen bg-[#4B2A48] flex items-center justify-center p-6 font-sans">
      <div className="bg-[#F5F0E6] p-10 md:p-16 max-w-md w-full shadow-2xl">
        <div className="text-center mb-10">
          <h1 className="font-serif text-3xl text-[#4B2A48] mb-2">Set a new password</h1>
          <p className="text-xs tracking-[0.2em] uppercase text-[#A3502F] font-medium">Peace and Afrova</p>
        </div>

        {state === 'waiting' && <p className="text-center text-sm text-[#4B2A48]">Checking your reset link...</p>}

        {state === 'invalid' && (
          <div className="text-center space-y-6">
            <p className="text-sm text-[#1A1A1A] leading-relaxed">This reset link is invalid, already used or expired. Ask for a new one.</p>
            <Link href="/admin/forgot-password" className="inline-block bg-[#4B2A48] text-white px-6 py-3 text-xs tracking-widest uppercase">Request a new link</Link>
          </div>
        )}

        {state === 'ready' && (
          <>
            {error && <div className="bg-red-100 text-red-700 p-3 text-sm mb-6 text-center font-medium border border-red-200">{error}</div>}
            <form onSubmit={submit} className="space-y-6">
              {email && <p className="text-xs text-center text-[#4A4A4A]">Account: <strong>{email}</strong></p>}
              <div>
                <label className="block text-xs tracking-widest uppercase text-[#4B2A48] mb-2 font-medium">New password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  minLength={MIN_PASSWORD_LENGTH}
                  className="w-full border-b border-[#4B2A48]/30 bg-transparent py-2 focus:outline-none focus:border-[#C9A961] transition text-[#1A1A1A]"
                  required
                />
                <p className="text-[11px] text-[#4A4A4A] mt-2">At least {MIN_PASSWORD_LENGTH} characters with letters and numbers. A passphrase works well.</p>
              </div>
              <div>
                <label className="block text-xs tracking-widest uppercase text-[#4B2A48] mb-2 font-medium">Confirm password</label>
                <input
                  type="password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                  className="w-full border-b border-[#4B2A48]/30 bg-transparent py-2 focus:outline-none focus:border-[#C9A961] transition text-[#1A1A1A]"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-[#4B2A48] text-white py-4 text-xs tracking-[0.2em] uppercase hover:bg-[#6B3F68] transition disabled:opacity-50 font-medium"
              >
                {loading ? 'Saving...' : 'Save new password'}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  )
}

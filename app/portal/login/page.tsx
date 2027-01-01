"use client"

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../../utils/supabase'
import { errMsg } from '../../../lib/errors'
import { passwordProblem } from '../../../lib/password-policy'

type Mode = 'signin' | 'signup'

export default function ClientLogin() {
  const router = useRouter()
  const [mode, setMode] = useState<Mode>('signin')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [offers, setOffers] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const [awaitingConfirm, setAwaitingConfirm] = useState(false)

  // Where to go after signing in. Only paths inside the portal are accepted, so the link cannot send a guest elsewhere.
  function nextPath() {
    const n = new URLSearchParams(window.location.search).get('next') || ''
    return n.startsWith('/portal/') && !n.startsWith('//') && !n.includes('\\') ? n : '/portal/dashboard'
  }

  function switchMode(m: Mode) { setMode(m); setError(''); setNotice(''); setAwaitingConfirm(false) }

  // Passwordless: a one-time link to the guest's email. Opening it signs them in, so there is no password to create or forget.
  async function sendMagicLink() {
    setError(''); setNotice('')
    if (!email) { setError('Enter your email address first, then tap the sign-in link button.'); return }
    setLoading(true)
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}${nextPath()}` },
    })
    setLoading(false)
    if (otpError) setError(otpError.message)
    else setNotice('Check your email. We sent a secure sign-in link. Open it on this device to continue.')
  }

  async function resendConfirmation() {
    setError(''); setNotice(''); setLoading(true)
    const { error: e } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${window.location.origin}${nextPath()}` } })
    setLoading(false)
    if (e) setError(e.message); else setNotice('We sent the confirmation email again. Check your inbox and spam folder.')
  }

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault()
    setError(''); setNotice('')
    try {
      if (mode === 'signup') {
        if (fullName.trim().length < 2) { setError('Please enter your full name.'); return }
        const problem = passwordProblem(password, email)
        if (problem) { setError(problem); return }
        if (password !== confirm) { setError('The two passwords do not match.'); return }
        setLoading(true)
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}${nextPath()}`,
            // Kept with the login until the email is verified. The server then creates the guest record and, only if ticked, the offers subscription.
            data: { full_name: fullName.trim(), marketing_opt_in: offers },
          },
        })
        if (authError) throw authError
        // An address that already has an account returns no new identity: point the guest to sign in instead of leaving them waiting for an email.
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setNotice('This email already has an account. Sign in below, or use the sign-in link if you forgot your password.')
          setMode('signin')
          return
        }
        if (!data.session) {
          setAwaitingConfirm(true)
          setNotice('Almost there. We sent a confirmation link to your email. Open it to activate your account and you will be signed in.')
          return
        }
        router.push(nextPath())
      } else {
        setLoading(true)
        const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (signInError) throw signInError
        router.push(nextPath())
      }
    } catch (err) {
      setError(errMsg(err) || 'Invalid email or password.')
    } finally {
      setLoading(false)
    }
  }

  const field = 'w-full border-b border-[#E5DFD3] bg-transparent py-2 focus:outline-none focus:border-[#C9A961]'
  const lab = 'block text-xs tracking-widest uppercase text-[#4B2A48] mb-2 font-medium'
  const tab = (m: Mode) => `flex-1 py-3 text-xs tracking-widest uppercase transition border-b-2 ${mode === m ? 'border-[#C9A961] text-[#4B2A48] font-bold' : 'border-transparent text-gray-400 hover:text-[#4B2A48]'}`

  return (
    <main className="min-h-screen bg-[#F5F0E6] flex items-center justify-center p-6">
      <div className="bg-white p-10 max-w-md w-full shadow-xl border border-[#E5DFD3]">
        <div className="text-center mb-8">
          <Link href="/" className="inline-block mb-6">
            <img src="/brand/horizontal-colour.svg" alt="Peace and Afrova" className="h-16 w-auto mx-auto" />
          </Link>
          <p className="text-xs tracking-[0.2em] uppercase text-[#A3502F]">Client Portal</p>
        </div>

        <div className="flex mb-8 border-b border-[#E5DFD3]" role="tablist">
          <button type="button" role="tab" aria-selected={mode === 'signin'} onClick={() => switchMode('signin')} className={tab('signin')}>Sign in</button>
          <button type="button" role="tab" aria-selected={mode === 'signup'} onClick={() => switchMode('signup')} className={tab('signup')}>Create account</button>
        </div>

        {mode === 'signup' && <p className="text-sm text-gray-600 mb-6">New here? Create your free account to follow your proposal, payments and trip details in one private place.</p>}
        {notice && <div className="bg-[#4B2A48]/10 text-[#4B2A48] p-3 text-sm mb-6 text-center border border-[#4B2A48]/20">{notice}</div>}
        {error && <div className="bg-red-50 text-red-600 p-3 text-sm mb-6 text-center border border-red-200">{error}</div>}

        <form onSubmit={handleAuth} className="space-y-6">
          {mode === 'signup' && (
            <div>
              <label className={lab} htmlFor="pa-name">Full name</label>
              <input id="pa-name" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} required maxLength={120} className={field} />
            </div>
          )}
          <div>
            <label className={lab} htmlFor="pa-email">Email Address</label>
            <input id="pa-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required className={field} />
          </div>
          <div>
            <label className={lab} htmlFor="pa-pass">Password</label>
            <input id="pa-pass" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} required className={field} />
            {mode === 'signup' && <p className="text-[11px] text-gray-400 mt-1">At least 12 characters, with letters and numbers.</p>}
          </div>
          {mode === 'signup' && (
            <>
              <div>
                <label className={lab} htmlFor="pa-confirm">Repeat password</label>
                <input id="pa-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required className={field} />
              </div>
              <label className="flex items-start gap-3 text-sm text-gray-700 cursor-pointer">
                <input type="checkbox" checked={offers} onChange={(e) => setOffers(e.target.checked)} className="mt-1 accent-[#4B2A48]" />
                <span>Send me occasional offers and travel ideas by email. I can unsubscribe at any time.</span>
              </label>
              <p className="text-[11px] text-gray-400">By creating an account you agree to our <Link href="/policies/terms" className="underline">Terms</Link> and <Link href="/policies/privacy" className="underline">Privacy Policy</Link>. Ticking the box above is optional.</p>
            </>
          )}
          <button type="submit" disabled={loading} className="w-full bg-[#4B2A48] text-white py-4 text-xs tracking-widest uppercase hover:bg-[#C9A961] hover:text-[#4B2A48] transition disabled:opacity-50">
            {loading ? 'Processing...' : mode === 'signup' ? 'Create Account' : 'Sign In'}
          </button>
        </form>

        {awaitingConfirm && (
          <button type="button" onClick={resendConfirmation} disabled={loading} className="mt-4 w-full text-xs text-[#A3502F] underline disabled:opacity-50">Did not get the email? Send it again</button>
        )}

        {mode === 'signin' && (
          <div className="mt-6 pt-6 border-t border-[#E5DFD3] text-center">
            <button type="button" onClick={sendMagicLink} disabled={loading} className="w-full border border-[#4B2A48] text-[#4B2A48] py-3 text-xs tracking-widest uppercase hover:bg-[#4B2A48] hover:text-white transition disabled:opacity-50">
              Email me a sign-in link instead
            </button>
            <p className="text-[11px] text-gray-400 mt-2">No password needed. Use the email address you gave us. Also the quickest way in if you forgot your password.</p>
          </div>
        )}

        <div className="mt-8 text-center">
          <Link href="/" className="text-xs text-gray-400 hover:text-[#4B2A48] block">&larr; Back to Website</Link>
        </div>
      </div>
    </main>
  )
}

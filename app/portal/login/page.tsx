"use client"

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../../utils/supabase'
import { errMsg } from '../../../lib/errors'

export default function ClientLogin() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [isRegistering, setIsRegistering] = useState(false)
  const [loading, setLoading] = useState(false)

  // Where to go after signing in. Only paths inside the portal are accepted, so the link cannot send a guest elsewhere.
  function nextPath() {
    const n = new URLSearchParams(window.location.search).get('next') || ''
    return n.startsWith('/portal/') && !n.startsWith('//') && !n.includes('\\') ? n : '/portal/dashboard'
  }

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

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      if (isRegistering) {
        // 1. Create the Secure Auth User
        const { data: authData, error: authError } = await supabase.auth.signUp({
          email,
          password,
        })

        if (authError) throw authError

        // The link between this login and your booking record is made on the server after the email address is verified.
        if (!authData.session) {
          setNotice('Almost there. We have sent a confirmation link to your email. Open it, then sign in here.')
          setLoading(false)
          return
        }
        router.push(nextPath())
        
      } else {
        // SECURE LOGIN
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        })

        if (error) throw error
        router.push(nextPath())
      }
    } catch (err) {
      setError(errMsg(err) || "Invalid email or password.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#F5F0E6] flex items-center justify-center p-6">
      <div className="bg-white p-10 max-w-md w-full shadow-xl border border-[#E5DFD3]">
        <div className="text-center mb-10">
          <Link href="/" className="inline-block mb-6">
            <img src="/brand/horizontal-colour.svg" alt="Peace and Afrova" className="h-16 w-auto mx-auto" />
          </Link>
          <p className="text-xs tracking-[0.2em] uppercase text-[#A3502F]">
            {isRegistering ? 'Create your account' : 'Client Portal'}
          </p>
        </div>

        {notice && <div className="bg-[#4B2A48]/10 text-[#4B2A48] p-3 text-sm mb-6 text-center border border-[#4B2A48]/20">{notice}</div>}

        {error && <div className="bg-red-50 text-red-600 p-3 text-sm mb-6 text-center border border-red-200">{error}</div>}

        <form onSubmit={handleAuth} className="space-y-6">
          <div>
            <label className="block text-xs tracking-widest uppercase text-[#4B2A48] mb-2 font-medium">Email Address</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="w-full border-b border-[#E5DFD3] bg-transparent py-2 focus:outline-none focus:border-[#C9A961]" />
          </div>
          <div>
            <label className="block text-xs tracking-widest uppercase text-[#4B2A48] mb-2 font-medium">Password</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required className="w-full border-b border-[#E5DFD3] bg-transparent py-2 focus:outline-none focus:border-[#C9A961]" />
          </div>
          <button type="submit" disabled={loading} className="w-full bg-[#4B2A48] text-white py-4 text-xs tracking-widest uppercase hover:bg-[#C9A961] hover:text-[#4B2A48] transition disabled:opacity-50">
            {loading ? 'Processing...' : isRegistering ? 'Create Account' : 'Sign In'}
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-[#E5DFD3] text-center">
          <button type="button" onClick={sendMagicLink} disabled={loading} className="w-full border border-[#4B2A48] text-[#4B2A48] py-3 text-xs tracking-widest uppercase hover:bg-[#4B2A48] hover:text-white transition disabled:opacity-50">
            Email me a sign-in link instead
          </button>
          <p className="text-[11px] text-gray-400 mt-2">No password needed. Use the email address you gave us.</p>
        </div>

        <div className="mt-8 text-center space-y-4">
          <button onClick={() => { setIsRegistering(!isRegistering); setError('') }} className="text-xs text-[#A3502F] underline block mx-auto">
            {isRegistering ? 'Already have an account? Sign In' : 'Need an account? Register here'}
          </button>
          <Link href="/" className="text-xs text-gray-400 hover:text-[#4B2A48] block">
            &larr; Back to Website
          </Link>
        </div>
      </div>
    </main>
  )
}
"use client"

import { useState } from 'react'
import Link from 'next/link'
import { supabase } from '../../utils/supabase'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/admin/reset-password`,
    })
    setLoading(false)
    // Rate limiting is the only error shown. Every other outcome shows the same message, so the page never reveals which emails have accounts.
    if (err && (err.status === 429 || /rate limit|seconds/i.test(err.message))) {
      setError('Please wait a minute before asking for another email.')
      return
    }
    setSent(true)
  }

  return (
    <main className="min-h-screen bg-[#4B2A48] flex items-center justify-center p-6 font-sans">
      <div className="bg-[#F5F0E6] p-10 md:p-16 max-w-md w-full shadow-2xl">
        <div className="text-center mb-10">
          <h1 className="font-serif text-3xl text-[#4B2A48] mb-2">Reset password</h1>
          <p className="text-xs tracking-[0.2em] uppercase text-[#A3502F] font-medium">Peace and Afrova</p>
        </div>

        {sent ? (
          <div className="text-center space-y-6">
            <p className="text-sm text-[#1A1A1A] leading-relaxed">
              If an account exists for <strong>{email.trim()}</strong>, a reset link is on its way. It opens this site and works once for a short time. Check your spam folder too.
            </p>
            <Link href="/admin/login" className="inline-block text-xs tracking-widest uppercase text-[#4B2A48] underline">Back to sign in</Link>
          </div>
        ) : (
          <>
            {error && <div className="bg-red-100 text-red-700 p-3 text-sm mb-6 text-center font-medium border border-red-200">{error}</div>}
            <form onSubmit={submit} className="space-y-6">
              <div>
                <label className="block text-xs tracking-widest uppercase text-[#4B2A48] mb-2 font-medium">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  className="w-full border-b border-[#4B2A48]/30 bg-transparent py-2 focus:outline-none focus:border-[#C9A961] transition text-[#1A1A1A]"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-[#4B2A48] text-white py-4 text-xs tracking-[0.2em] uppercase hover:bg-[#6B3F68] transition disabled:opacity-50 font-medium"
              >
                {loading ? 'Sending...' : 'Email me a reset link'}
              </button>
              <div className="text-center">
                <Link href="/admin/login" className="text-xs tracking-widest uppercase text-[#4B2A48] underline">Back to sign in</Link>
              </div>
            </form>
          </>
        )}
      </div>
    </main>
  )
}

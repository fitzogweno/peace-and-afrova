"use client"

import { useEffect, useState } from 'react'
import { supabase } from '../../utils/supabase'
import { passwordProblem, MIN_PASSWORD_LENGTH } from '../../../lib/password-policy'

export default function AdminAccount() {
  const [email, setEmail] = useState('')
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user.email || ''))
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setDone(false)
    const problem = passwordProblem(password, email)
    if (problem) { setError(problem); return }
    if (password !== confirm) { setError('The two new passwords do not match.'); return }
    if (password === current) { setError('The new password must be different from the current one.'); return }
    setLoading(true)
    // Prove the person at the keyboard knows the current password, not just that the browser is still signed in.
    const { error: authErr } = await supabase.auth.signInWithPassword({ email, password: current })
    if (authErr) { setError('The current password is not correct.'); setLoading(false); return }
    const { error: updErr } = await supabase.auth.updateUser({ password })
    if (updErr) { setError(updErr.message); setLoading(false); return }
    // Sign out every other device or browser; this one stays signed in.
    await supabase.auth.signOut({ scope: 'others' })
    setCurrent(''); setPassword(''); setConfirm('')
    setDone(true)
    setLoading(false)
  }

  const input = 'w-full border-b border-[#4B2A48]/30 bg-transparent py-2 focus:outline-none focus:border-[#C9A961] transition text-[#1A1A1A]'
  const label = 'block text-xs tracking-widest uppercase text-[#4B2A48] mb-2 font-medium'

  return (
    <div className="max-w-xl">
      <h1 className="font-serif text-3xl text-[#4B2A48] mb-2">Account and security</h1>
      <p className="text-sm text-[#4A4A4A] mb-8">Signed in as <strong>{email || '...'}</strong></p>

      <form onSubmit={submit} className="bg-white border border-[#E5DFD3] p-8 space-y-6">
        <h2 className="font-serif text-xl text-[#4B2A48]">Change password</h2>
        {error && <div className="bg-red-100 text-red-700 p-3 text-sm font-medium border border-red-200">{error}</div>}
        {done && <div className="bg-green-100 text-green-800 p-3 text-sm font-medium border border-green-200">Password changed. Other devices have been signed out.</div>}
        <div>
          <label className={label}>Current password</label>
          <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" className={input} required />
        </div>
        <div>
          <label className={label}>New password</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} className={input} required />
          <p className="text-[11px] text-[#4A4A4A] mt-2">At least {MIN_PASSWORD_LENGTH} characters with letters and numbers.</p>
        </div>
        <div>
          <label className={label}>Confirm new password</label>
          <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" className={input} required />
        </div>
        <button type="submit" disabled={loading} className="bg-[#4B2A48] text-white px-8 py-3 text-xs tracking-[0.2em] uppercase hover:bg-[#6B3F68] transition disabled:opacity-50 font-medium">
          {loading ? 'Saving...' : 'Change password'}
        </button>
      </form>
    </div>
  )
}

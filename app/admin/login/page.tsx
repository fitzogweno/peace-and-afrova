"use client"

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '../../utils/supabase'
import { adminFetch } from '../../../lib/admin-fetch'

export default function AdminLogin() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState('')

  // This forces the button to reset if the user hits the "Back" button
  useEffect(() => {
    setLoading(false)
    setError('')
    setPassword('')
    if (new URLSearchParams(window.location.search).get('reset') === '1') setNotice('Password updated. Sign in with your new password.')
  }, [])

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      // 1. Authenticate with Supabase
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({ 
        email, 
        password 
      })
      
      if (authError) {
        setError(authError.message)
        setLoading(false)
        return
      }

      // 2. Ask the server whether this account is an administrator (the same ADMIN_EMAILS rule every admin action uses).
      if (authData?.user) {
        const res = await adminFetch('/api/admin/session')

        if (!res.ok) {
          await supabase.auth.signOut()
          setError(res.status === 403 || res.status === 401
            ? 'This account does not have admin access.'
            : 'Could not check admin access. Please try again.')
          setLoading(false)
          return
        }

        // 3. Success!
        router.push('/admin')
      }
    } catch (err: any) {
      setError("An unexpected error occurred. Check your console.")
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#1B4D3E] flex items-center justify-center p-6 font-sans">
      <div className="bg-[#F5F0E6] p-10 md:p-16 max-w-md w-full shadow-2xl">
        <div className="text-center mb-10">
          <h1 className="font-serif text-3xl text-[#1B4D3E] mb-2">Admin Portal</h1>
          <p className="text-xs tracking-[0.2em] uppercase text-[#3D8B8B] font-medium">Peace and Afrova</p>
        </div>

        {notice && !error && (
          <div className="bg-green-100 text-green-800 p-3 text-sm mb-6 text-center font-medium border border-green-200">
            {notice}
          </div>
        )}

        {error && (
          <div className="bg-red-100 text-red-700 p-3 text-sm mb-6 text-center font-medium border border-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-6">
          <div>
            <label className="block text-xs tracking-widest uppercase text-[#1B4D3E] mb-2 font-medium">Email</label>
            <input 
              type="email" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full border-b border-[#1B4D3E]/30 bg-transparent py-2 focus:outline-none focus:border-[#C9A961] transition text-[#1A1A1A]" 
              required 
            />
          </div>
          <div>
            <label className="block text-xs tracking-widest uppercase text-[#1B4D3E] mb-2 font-medium">Password</label>
            <input 
              type="password" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border-b border-[#1B4D3E]/30 bg-transparent py-2 focus:outline-none focus:border-[#C9A961] transition text-[#1A1A1A]" 
              required 
            />
          </div>
          <button 
            type="submit" 
            disabled={loading}
            className="w-full bg-[#1B4D3E] text-white py-4 text-xs tracking-[0.2em] uppercase hover:bg-[#2A6B58] transition disabled:opacity-50 font-medium"
          >
            {loading ? 'Authenticating...' : 'Sign In'}
          </button>
          <div className="text-center">
            <Link href="/admin/forgot-password" className="text-xs tracking-widest uppercase text-[#1B4D3E] underline">Forgot password?</Link>
          </div>
        </form>
      </div>
    </main>
  )
}
"use client"

import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'

function Inner() {
  const token = useSearchParams().get('t') || ''
  const [state, setState] = useState<'ask' | 'busy' | 'done' | 'bad'>('ask')

  // A button (not an automatic action) so an email scanner that opens links cannot unsubscribe someone by accident.
  async function confirm() {
    setState('busy')
    try {
      const res = await fetch('/api/unsubscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })
      setState(res.ok ? 'done' : 'bad')
    } catch { setState('bad') }
  }

  return (
    <main className="min-h-screen bg-[#F5F0E6] flex items-center justify-center p-6">
      <div className="bg-white p-10 max-w-md w-full shadow-xl border border-[#E5DFD3] text-center">
        <img src="/brand/horizontal-colour.svg" alt="Peace and Afrova" className="h-14 w-auto mx-auto mb-6" />
        {state === 'done' ? (
          <>
            <h1 className="font-serif text-2xl text-[#4B2A48] mb-3">You are unsubscribed</h1>
            <p className="text-sm text-gray-600 mb-6">You will no longer receive offers from us. Emails about a trip you have booked will still reach you.</p>
          </>
        ) : state === 'bad' || !token ? (
          <>
            <h1 className="font-serif text-2xl text-[#4B2A48] mb-3">This link is not valid</h1>
            <p className="text-sm text-gray-600 mb-6">It may be incomplete or already used. Write to hello@peaceandafrova.com and we will remove you.</p>
          </>
        ) : (
          <>
            <h1 className="font-serif text-2xl text-[#4B2A48] mb-3">Unsubscribe from offers?</h1>
            <p className="text-sm text-gray-600 mb-6">You will stop receiving offers and travel ideas. Emails about a trip you have booked are not affected.</p>
            <button onClick={confirm} disabled={state === 'busy'} className="w-full bg-[#4B2A48] text-white py-3 text-xs tracking-widest uppercase hover:bg-[#C9A961] hover:text-[#4B2A48] transition disabled:opacity-50">
              {state === 'busy' ? 'Please wait...' : 'Yes, unsubscribe me'}
            </button>
          </>
        )}
        <Link href="/" className="text-xs text-gray-400 hover:text-[#4B2A48] block mt-6">&larr; Back to website</Link>
      </div>
    </main>
  )
}

export default function UnsubscribePage() {
  return <Suspense fallback={null}><Inner /></Suspense>
}

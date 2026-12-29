"use client"

import { useEffect } from 'react'

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error) }, [error])
  return (
    <main className="min-h-screen bg-[#F5F0E6] text-[#1A1A1A] flex items-center justify-center px-6 font-sans">
      <div className="text-center max-w-xl">
        <div className="text-xs tracking-[0.3em] uppercase text-[#A3502F] mb-6 font-bold">Something went wrong</div>
        <h1 className="font-serif text-4xl md:text-5xl text-[#4B2A48] mb-6">We hit a small wave</h1>
        <p className="text-[#4A4A4A] font-light leading-relaxed mb-10">
          The page could not load. Please try again. If it keeps happening, message us and we will sort it out.
        </p>
        <button onClick={reset} className="bg-[#4B2A48] text-white px-8 py-4 text-xs tracking-widest uppercase font-bold hover:bg-[#C9A961] hover:text-[#4B2A48] transition">
          Try again
        </button>
      </div>
    </main>
  )
}

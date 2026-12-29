import Link from 'next/link'
import { TOUR_OPERATOR_ENABLED } from '../lib/features'

export default function NotFound() {
  return (
    <main className="min-h-screen bg-[#4B2A48] text-white flex items-center justify-center px-6 font-sans">
      <div className="text-center max-w-xl">
        <div className="text-xs tracking-[0.3em] uppercase text-[#C9A961] mb-6 font-bold">Error 404</div>
        <h1 className="font-serif text-5xl md:text-6xl mb-6">This page has drifted away</h1>
        <p className="text-white/80 font-light leading-relaxed mb-10">
          The page you are looking for does not exist or is not available. Let us take you somewhere better.
        </p>
        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <Link href="/" className="bg-[#C9A961] text-[#4B2A48] px-8 py-4 text-xs tracking-widest uppercase font-bold hover:bg-white transition">Back to home</Link>
          <Link href="/contact" className="border border-white/70 px-8 py-4 text-xs tracking-widest uppercase font-bold hover:bg-white/10 transition">
            {TOUR_OPERATOR_ENABLED ? 'Contact us' : 'Contact us on WhatsApp'}
          </Link>
        </div>
      </div>
    </main>
  )
}

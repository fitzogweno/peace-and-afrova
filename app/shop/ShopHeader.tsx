import Link from 'next/link'
import { whatsappLink } from '../../lib/features'

export default function ShopHeader() {
  return (
    <header className="sticky top-0 z-40 bg-[#1B4D3E]/95 backdrop-blur border-b border-white/10 font-sans">
      <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-6">
        <Link href="/" aria-label="Peace and Afrova home">
          <div className="text-white font-serif text-xl font-bold tracking-wider leading-tight">PEACE & AFROVA</div>
          <div className="text-[#C9A961] text-[10px] tracking-[0.25em] uppercase">Hair · Beauty · Perfumery</div>
        </Link>
        <nav className="hidden md:flex items-center gap-8 text-white text-xs tracking-[0.2em] uppercase font-light">
          <Link href="/#shop" className="hover:text-[#C9A961] transition">Shop</Link>
          <Link href="/#how" className="hover:text-[#C9A961] transition">How it works</Link>
          <Link href="/about" className="hover:text-[#C9A961] transition">About</Link>
          <Link href="/contact" className="hover:text-[#C9A961] transition">Contact</Link>
        </nav>
        <div className="flex items-center gap-3">
          <a
            href={whatsappLink('Hello Peace and Afrova, I would like help choosing hair or beauty products.')}
            target="_blank" rel="noopener noreferrer"
            className="bg-[#C9A961] text-[#1B4D3E] px-4 sm:px-5 py-3 text-[11px] tracking-widest uppercase font-bold hover:bg-white transition whitespace-nowrap"
          >
            <span className="hidden sm:inline">Order on WhatsApp</span>
            <span className="sm:hidden">Order</span>
          </a>
          <details className="md:hidden relative">
            <summary className="list-none cursor-pointer text-white p-2 [&::-webkit-details-marker]:hidden" aria-label="Open menu">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </summary>
            <nav className="absolute right-0 top-full mt-3 w-56 bg-[#1B4D3E] border border-white/15 shadow-2xl p-5 flex flex-col gap-5 text-white text-xs tracking-[0.2em] uppercase font-light">
              <Link href="/#shop" className="hover:text-[#C9A961] transition">Shop</Link>
              <Link href="/#how" className="hover:text-[#C9A961] transition">How it works</Link>
              <Link href="/about" className="hover:text-[#C9A961] transition">About</Link>
              <Link href="/contact" className="hover:text-[#C9A961] transition">Contact</Link>
            </nav>
          </details>
        </div>
      </div>
    </header>
  )
}

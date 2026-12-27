import type { Metadata } from 'next'
import { BUSINESS, whatsappLink } from '../../../lib/features'
import ShopHeader from '../ShopHeader'

export const metadata: Metadata = { title: 'Contact', description: 'Order or ask a question on WhatsApp or by email.' }

export default function ShopContact() {
  return (
    <main className="bg-[#F5F0E6] text-[#1A1A1A] font-sans min-h-screen">
      <ShopHeader />
      <div className="max-w-3xl mx-auto px-6 py-20">
        <div className="text-xs tracking-[0.3em] uppercase text-[#3D8B8B] mb-3 font-bold">Contact</div>
        <h1 className="font-serif text-4xl md:text-5xl text-[#1B4D3E] mb-8">Order or ask a question</h1>
        <p className="text-[#4A4A4A] font-light leading-relaxed mb-10">
          The fastest way to reach us is WhatsApp. Send a photo of the look you want, or tell us what you are looking for, and we will reply with a recommendation and a price.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-[#E5DFD3] p-8">
            <h2 className="font-serif text-2xl text-[#1B4D3E] mb-2">WhatsApp</h2>
            <p className="text-sm text-[#4A4A4A] mb-5">{BUSINESS.whatsappDisplay}</p>
            <a href={whatsappLink('Hello Peace and Afrova, I would like to place an order.')} target="_blank" rel="noopener noreferrer"
               className="inline-block bg-[#25D366] text-white px-6 py-3 text-xs tracking-widest uppercase font-bold hover:bg-[#128C7E] transition">
              Open WhatsApp
            </a>
          </div>
          <div className="bg-white border border-[#E5DFD3] p-8">
            <h2 className="font-serif text-2xl text-[#1B4D3E] mb-2">Email</h2>
            <a href={`mailto:${BUSINESS.email}`} className="text-sm text-[#1B4D3E] underline break-all">{BUSINESS.email}</a>
            <p className="text-sm text-[#4A4A4A] mt-5">{BUSINESS.address}</p>
          </div>
        </div>
        <p className="text-xs text-[#4A4A4A] mt-8">The address is our registered office. We do not run a public shop, so please do not visit without an arrangement.</p>
      </div>
    </main>
  )
}

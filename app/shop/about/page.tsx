import type { Metadata } from 'next'
import { BUSINESS, whatsappLink } from '../../../lib/features'
import ShopHeader from '../ShopHeader'

export const metadata: Metadata = { title: 'About', description: 'Who we are and what we do.' }

export default function ShopAbout() {
  return (
    <main className="bg-[#F5F0E6] text-[#1A1A1A] font-sans min-h-screen">
      <ShopHeader />
      <div className="max-w-3xl mx-auto px-6 py-20">
        <div className="text-xs tracking-[0.3em] uppercase text-[#3D8B8B] mb-3 font-bold">About us</div>
        <h1 className="font-serif text-4xl md:text-5xl text-[#1B4D3E] mb-8">Hair and beauty, made simple</h1>
        <div className="space-y-6 text-[#4A4A4A] font-light leading-relaxed">
          <p>
            Peace and Afrova sells braiding hair, wigs, extensions and accessories, together with perfumery and cosmetic articles, online and with delivery in Mauritius. We serve
            Mauritius’s international community, including expatriates, students and professionals, who often find it hard to get these products in one reliable place.
          </p>
          <p>
            Our approach is personal. You send us a photo of the look you want. We work out the hair type, quantity, colour and length, and send you a clear price. You confirm,
            and we deliver. We keep the range focused and expand it only where customers ask for more.
          </p>
          <p>
            We do not run a public shop. Everything is ordered through WhatsApp and this website, which keeps our prices fair and our service quick.
          </p>
        </div>
        <div className="mt-12 bg-white border border-[#E5DFD3] p-8 text-sm">
          <h2 className="font-serif text-2xl text-[#1B4D3E] mb-4">Company details</h2>
          <dl className="space-y-2">
            <div className="flex gap-4"><dt className="w-48 text-[#4A4A4A]">Legal name</dt><dd>{BUSINESS.legalName}</dd></div>
            <div className="flex gap-4"><dt className="w-48 text-[#4A4A4A]">Business Registration No.</dt><dd>{BUSINESS.brn}</dd></div>
            <div className="flex gap-4"><dt className="w-48 text-[#4A4A4A]">Address</dt><dd>{BUSINESS.address}</dd></div>
          </dl>
        </div>
        <a href={whatsappLink('Hello Peace and Afrova, I would like help choosing products.')} target="_blank" rel="noopener noreferrer"
           className="inline-block mt-10 bg-[#1B4D3E] text-white px-8 py-4 text-xs tracking-widest uppercase font-bold hover:bg-[#C9A961] hover:text-[#1B4D3E] transition">
          Talk to us on WhatsApp
        </a>
      </div>
    </main>
  )
}

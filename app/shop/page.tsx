import type { Metadata } from 'next'
import { BUSINESS, whatsappLink } from '../../lib/features'
import ShopHeader from './ShopHeader'

export const metadata: Metadata = {
  title: { absolute: 'Peace and Afrova | African Hair, Beauty and Perfumery in Mauritius' },
  description: 'Braiding hair, wigs, extensions and accessories, plus perfumery and cosmetics, delivered in Mauritius with personal style advice on WhatsApp.',
}

const CATEGORIES = [
  { title: 'Braiding hair', text: 'Pre-stretched, box-braid, knotless and boho styles in a curated range of colours.', ask: 'braiding hair' },
  { title: 'Wigs', text: 'Synthetic wigs in bob, straight, wavy and curly styles.', ask: 'a wig' },
  { title: 'Extensions and accessories', text: 'Hair extensions, wig caps, bonnets, combs and brushes.', ask: 'extensions or accessories' },
  { title: 'Perfumery and cosmetics', text: 'Fragrances and cosmetic articles chosen for quality and value.', ask: 'perfumery or cosmetics' },
]

const STEPS = [
  { n: '01', title: 'Show us the look', text: 'Send a photo of the style you want on WhatsApp, or tell us what you need.' },
  { n: '02', title: 'Get a priced recommendation', text: 'We identify the hair type, quantity, colour and length, and send you a clear price before you pay.' },
  { n: '03', title: 'Confirm and receive', text: 'Once you confirm and pay, your order is packed and delivered to your door by courier.' },
]

export default function ShopHome() {
  return (
    <main className="bg-[#F5F0E6] text-[#1A1A1A] font-sans">
      <ShopHeader />

      <section className="relative bg-[#1B4D3E] text-white overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-[#1B4D3E] via-[#1B4D3E] to-[#0f3328]" />
        <div className="relative max-w-5xl mx-auto px-6 py-24 md:py-36 text-center">
          <div className="text-xs tracking-[0.3em] uppercase text-[#C9A961] mb-6 font-bold">Hair · Beauty · Perfumery</div>
          <h1 className="font-serif text-5xl md:text-7xl leading-tight mb-8">Show us the look.<br />We’ll sort the hair.</h1>
          <p className="text-lg md:text-xl opacity-90 max-w-2xl mx-auto mb-12 font-light leading-relaxed">
            Braiding hair, wigs, extensions and accessories, plus perfumery and cosmetics, delivered in Mauritius with personal style advice on WhatsApp.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <a href={whatsappLink('Hello Peace and Afrova, I would like to order. Here is the look I want:')} target="_blank" rel="noopener noreferrer"
               className="bg-[#C9A961] text-[#1B4D3E] px-8 py-4 text-xs tracking-widest uppercase font-bold hover:bg-white transition">
              Order on WhatsApp
            </a>
            <a href="#how" className="border border-white text-white px-8 py-4 text-xs tracking-widest uppercase font-bold hover:bg-white/10 transition">
              How it works
            </a>
          </div>
        </div>
      </section>

      <section id="shop" className="py-24 px-6">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-14">
            <div className="text-xs tracking-[0.3em] uppercase text-[#3D8B8B] mb-3 font-bold">The range</div>
            <h2 className="font-serif text-4xl md:text-5xl text-[#1B4D3E]">What we sell</h2>
            <p className="text-[#4A4A4A] mt-4 max-w-2xl mx-auto font-light">
              A deliberately focused range. Current stock and prices are confirmed on WhatsApp, and the online catalogue is being added.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {CATEGORIES.map((c) => (
              <div key={c.title} className="bg-white border border-[#E5DFD3] p-8 flex flex-col">
                <div className="w-10 h-px bg-[#C9A961] mb-6" />
                <h3 className="font-serif text-2xl text-[#1B4D3E] mb-3">{c.title}</h3>
                <p className="text-sm text-[#4A4A4A] font-light leading-relaxed flex-1">{c.text}</p>
                <a href={whatsappLink(`Hello Peace and Afrova, I would like to ask about ${c.ask}.`)} target="_blank" rel="noopener noreferrer"
                   className="mt-6 text-xs tracking-widest uppercase font-bold text-[#1B4D3E] hover:text-[#C9A961] transition">
                  Ask about this →
                </a>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="py-24 px-6 bg-white">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-14">
            <div className="text-xs tracking-[0.3em] uppercase text-[#3D8B8B] mb-3 font-bold">Simple by design</div>
            <h2 className="font-serif text-4xl md:text-5xl text-[#1B4D3E]">How it works</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
            {STEPS.map((s) => (
              <div key={s.n}>
                <div className="text-[#C9A961] font-serif italic text-3xl mb-3">{s.n}</div>
                <h3 className="font-serif text-2xl text-[#1B4D3E] mb-3">{s.title}</h3>
                <p className="text-sm text-[#4A4A4A] font-light leading-relaxed">{s.text}</p>
              </div>
            ))}
          </div>
          <div className="mt-16 border border-[#E5DFD3] bg-[#FAF7F0] p-8 md:p-10 text-center">
            <h3 className="font-serif text-2xl text-[#1B4D3E] mb-3">Hairstyle kits</h3>
            <p className="text-sm text-[#4A4A4A] font-light max-w-2xl mx-auto leading-relaxed">
              Not sure what a style needs? Ask for a kit: a pre-assembled bundle, such as a knotless braid kit, with the right types and quantities already chosen.
            </p>
          </div>
        </div>
      </section>

      <section className="py-24 px-6">
        <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-8 text-center">
          {[
            { t: 'Personal advice', d: 'A real person helps you choose, so you buy the right product the first time.' },
            { t: 'Clear prices', d: 'You see the full price before you pay. No surprises at delivery.' },
            { t: 'Delivered to you', d: 'Courier delivery in Mauritius. You do not need to find a shop.' },
          ].map((x) => (
            <div key={x.t} className="bg-white border border-[#E5DFD3] p-8">
              <h3 className="font-serif text-xl text-[#1B4D3E] mb-3">{x.t}</h3>
              <p className="text-sm text-[#4A4A4A] font-light leading-relaxed">{x.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="py-14 px-6 bg-[#1B4D3E] text-white text-center">
        <p className="text-xs tracking-[0.25em] uppercase text-[#C9A961] mb-3">Registered in Mauritius</p>
        <p className="text-sm font-light opacity-90">
          {BUSINESS.legalName} · Business Registration Number {BUSINESS.brn}
        </p>
        <p className="text-sm font-light opacity-70 mt-1">{BUSINESS.address}</p>
      </section>
    </main>
  )
}

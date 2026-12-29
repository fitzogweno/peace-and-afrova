"use client"

import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { ArrowLeft, ArrowRight, Accessibility, Compass } from 'lucide-react'

const ALL_JOURNEYS = [
  {
    slug: 'the-honeymoon-escape',
    title: 'The Honeymoon Escape',
    duration: '10 Days',
    destination: 'Mauritius',
    type: 'Honeymoon',
    style: 'Luxury',
    image: 'https://images.unsplash.com/photo-1544551763-46a013bb70d5?w=1200&q=80',
    tag: '01 · ROMANCE',
    desc: 'A romantic island experience combining secluded stays, private dining, ocean adventures and unforgettable moments.'
  },
  {
    slug: 'the-family-island-hopper',
    title: 'The Family Island Hopper',
    duration: '12 Days',
    destination: 'Mauritius & Rodrigues',
    type: 'Family',
    style: 'Luxury',
    image: 'https://images.unsplash.com/photo-1602002418082-a4443e081dd1?w=1200&q=80',
    tag: '02 · FAMILY',
    desc: 'A thoughtfully designed family adventure combining the luxurious resorts of Mauritius with the untouched, authentic beauty of Rodrigues.'
  },
  {
    slug: 'the-private-island-discovery',
    title: 'The Private Island Discovery',
    duration: '5 Days',
    destination: 'Mauritius',
    type: 'VIP',
    style: 'Ultra Luxury',
    image: 'https://images.unsplash.com/photo-1567899378494-47b22a2ae96a?w=1200&q=80',
    tag: '03 · EXCLUSIVE',
    desc: 'An exclusive escape built around scenic flights, private transfers, ocean experiences and extraordinary landscapes.'
  }
]

const FILTERS = ['All', 'Honeymoon', 'Family', 'VIP']

export default function JourneysPage() {
  const [activeFilter, setActiveFilter] = useState('All')

  const filteredJourneys = activeFilter === 'All' 
    ? ALL_JOURNEYS 
    : ALL_JOURNEYS.filter(j => j.type === activeFilter)

  return (
    <main className="min-h-screen bg-[#F5F0E6] font-sans text-[#1A1A1A] pb-24">
      
      {/* NAVIGATION */}
      <nav className="bg-[#4B2A48] px-6 py-8">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <Link href="/" className="text-white flex items-center gap-3">
            <Image src="/brand/horizontal-reversed.svg" alt="Peace and Afrova" width={163} height={40} className="h-14 w-auto object-contain" />
          </Link>
          <Link href="/" className="text-xs tracking-widest uppercase text-white/70 hover:text-[#C9A961] transition-colors flex items-center gap-2">
            <ArrowLeft size={16} /> Back to Home
          </Link>
        </div>
      </nav>

      {/* HEADER */}
      <section className="pt-24 pb-12 px-6 text-center">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center justify-center gap-3 mb-4">
            <Compass className="text-[#C9A961]" size={28} />
            <div className="text-[10px] tracking-[0.3em] uppercase text-[#C9A961] font-bold">Curated Inspirations</div>
          </div>
          <h1 className="font-serif text-5xl md:text-7xl text-[#4B2A48] mb-6 font-light">
            Signature Journeys
          </h1>
          <div className="w-16 h-px bg-[#C9A961] mx-auto mb-8" />
          <p className="text-xl text-[#4A4A4A] leading-relaxed font-light">
            A collection of thoughtfully designed itineraries. Use these as inspiration, or let us tailor something entirely unique for you.
          </p>
        </div>
      </section>

      {/* FILTER BAR */}
      <section className="py-8 px-6 sticky top-0 bg-[#F5F0E6]/90 backdrop-blur-md z-40 border-b border-[#E5DFD3]">
        <div className="max-w-7xl mx-auto flex flex-wrap justify-center gap-3">
          {FILTERS.map((filter) => (
            <button
              key={filter}
              onClick={() => setActiveFilter(filter)}
              className={`px-6 py-2 text-xs font-bold uppercase tracking-widest transition-all rounded-full border ${
                activeFilter === filter 
                  ? 'bg-[#4B2A48] text-white border-[#4B2A48] shadow-md' 
                  : 'bg-transparent text-gray-500 border-[#E5DFD3] hover:border-[#C9A961] hover:text-[#4B2A48]'
              }`}
            >
              {filter}
            </button>
          ))}
        </div>
      </section>

      {/* JOURNEYS LIST */}
      <section className="px-6 mt-12">
        <div className="max-w-7xl mx-auto space-y-24 mb-24">
          {filteredJourneys.map((journey, index) => {
            const params = new URLSearchParams({
              destination: journey.destination,
              journey_type: journey.type,
              duration: journey.duration,
              style: journey.style,
              activity: journey.title,
            }).toString()

            return (
              <article key={journey.title} className={`flex flex-col md:flex-row gap-12 items-center ${index % 2 !== 0 ? 'md:flex-row-reverse' : ''}`}>
                
                {/* Image */}
                <div className="w-full md:w-1/2">
                  <Link href={`/journeys/${journey.slug}`} className="block group relative aspect-[4/3] overflow-hidden rounded-sm shadow-xl">
                    <Image
                      src={journey.image}
                      alt={journey.title}
                      fill
                      sizes="(max-width: 768px) 100vw, 50vw"
                      priority={index === 0}
                      className="object-cover group-hover:scale-105 transition duration-700"
                    />
                    <div className="absolute top-6 left-6 z-10 bg-[#4B2A48] text-[#C9A961] px-4 py-2 text-xs font-bold uppercase tracking-widest">
                      {journey.tag}
                    </div>
                  </Link>
                </div>

                {/* Content */}
                <div className="w-full md:w-1/2 text-left">
                  <div className="flex items-center gap-4 text-xs tracking-widest uppercase text-[#777777] font-bold mb-4">
                    <span>{journey.destination}</span>
                    <span className="w-1 h-1 bg-[#C9A961] rounded-full"></span>
                    <span>{journey.duration}</span>
                  </div>
                  <h2 className="font-serif text-4xl text-[#4B2A48] mb-6">
                    {journey.title}
                  </h2>
                  <p className="text-lg text-[#4A4A4A] font-light leading-relaxed mb-8">
                    {journey.desc}
                  </p>
                  
                  <div className="flex flex-wrap gap-2 mb-10">
                    <span className="bg-white border border-[#E5DFD3] px-3 py-1 text-[10px] uppercase tracking-widest text-[#777777]">{journey.style}</span>
                    <span className="bg-white border border-[#E5DFD3] px-3 py-1 text-[10px] uppercase tracking-widest text-[#777777]">{journey.type}</span>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-4">
                    <Link
                      href={`/journeys/${journey.slug}`}
                      className="inline-flex justify-center items-center gap-3 border border-[#4B2A48] text-[#4B2A48] px-8 py-4 text-xs tracking-widest uppercase font-bold hover:bg-[#4B2A48] hover:text-white transition-colors"
                    >
                      View Itinerary <ArrowRight size={16} />
                    </Link>
                    <Link
                      href={`/bespoke?${params}`}
                      className="inline-flex justify-center items-center gap-3 bg-[#C9A961] text-[#4B2A48] px-8 py-4 text-xs tracking-widest uppercase font-bold hover:bg-[#4B2A48] hover:text-white transition-colors"
                    >
                      Enquire Now
                    </Link>
                  </div>
                </div>

              </article>
            )
          })}
        </div>
      </section>

      {/* INCLUSIVE JOURNEYS CTA */}
      <section className="px-6 mb-24">
        <div className="max-w-7xl mx-auto bg-[#4B2A48] text-white p-10 md:p-16 text-center shadow-2xl relative overflow-hidden">
          <div className="relative z-10">
            <Accessibility className="mx-auto text-[#C9A961] mb-4" size={40} strokeWidth={1} />
            <div className="text-[10px] tracking-[0.3em] uppercase text-[#C9A961] mb-4 font-bold">Travel is for everyone</div>
            <h2 className="font-serif text-3xl md:text-4xl mb-6">Inclusive Journeys</h2>
            <p className="text-white/80 font-light max-w-2xl mx-auto mb-8 text-sm md:text-base">
              Thoughtfully designed travel experiences, tailored around individual accessibility requirements, comfort and preferences.
            </p>
            <Link href="/bespoke?journey_type=Inclusive" className="inline-block border border-[#C9A961] text-[#C9A961] px-8 py-4 text-xs tracking-widest uppercase font-bold hover:bg-[#C9A961] hover:text-[#4B2A48] transition duration-300">
              Plan an Inclusive Journey
            </Link>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-24 px-6 bg-white border-t border-[#E5DFD3]">
        <div className="max-w-3xl mx-auto text-center">
          <h2 className="font-serif text-4xl md:text-5xl text-[#4B2A48] mb-6">
            Not quite what you had in mind?
          </h2>
          <div className="w-16 h-px bg-[#C9A961] mx-auto mb-8" />
          <p className="text-lg text-[#4A4A4A] mb-12 font-light">
            Tell us what you dream of, and we will architect an entirely bespoke itinerary from scratch.
          </p>
          <Link href="/bespoke" className="inline-block bg-[#4B2A48] text-white px-10 py-4 text-xs tracking-widest uppercase font-bold hover:bg-[#C9A961] hover:text-[#4B2A48] transition">
            Begin Your Enquiry
          </Link>
        </div>
      </section>

    </main>
  )
}
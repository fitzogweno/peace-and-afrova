"use client"

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../../utils/supabase'
import { Plane, LogOut, ArrowRight } from 'lucide-react'
import { whatsappLink } from '../../../lib/features'
import { adminFetch } from '../../../lib/admin-fetch'

export default function ClientDashboard() {
  const router = useRouter()
  const [bookings, setBookings] = useState<any[]>([])
  const [clientName, setClientName] = useState('')
  const [loading, setLoading] = useState(true)
  const [offers, setOffers] = useState<boolean | null>(null)

  useEffect(() => {
    async function fetchData() {
      // 1. SECURE: Check Supabase Auth Session
      const { data: { session } } = await supabase.auth.getSession()
      
      if (!session) {
        router.push('/portal/login')
        return
      }

      // 2. The server verifies the login, links it to the customer record (verified email only) and returns this client's trips.
      const res = await adminFetch('/api/portal/me')
      if (res.status === 403) {
        const { error } = await res.json()
        alert(error)
        await supabase.auth.signOut()
        router.push('/portal/login')
        return
      }
      if (res.ok) {
        const { customer, bookings: bookingsData } = await res.json()
        setClientName(customer.full_name)
        setBookings(bookingsData)
      }
      const m = await adminFetch('/api/portal/marketing')
      if (m.ok) setOffers((await m.json()).subscribed)
      setLoading(false)
    }
    fetchData()
  }, [router])

  async function toggleOffers(next: boolean) {
    setOffers(next)
    const r = await adminFetch('/api/portal/marketing', { method: 'POST', body: JSON.stringify({ subscribe: next }) })
    if (!r.ok) setOffers(!next)
  }

  async function handleLogout() {
    await supabase.auth.signOut()
    router.push('/portal/login')
  }

  return (
    <main className="min-h-screen bg-[#F5F0E6] p-6 md:p-12 font-sans text-[#1A1A1A]">
      <div className="max-w-4xl mx-auto">
        
        <div className="flex justify-between items-center mb-12 border-b border-[#E5DFD3] pb-6">
          <div>
            <h1 className="font-serif text-4xl text-[#4B2A48]">{bookings.length === 0 && !loading ? 'Welcome' : 'Welcome back'}{clientName && clientName !== 'Valued Guest' ? `, ${clientName}` : ''}</h1>
            <p className="text-sm text-gray-500 mt-1">Your private travel history with Peace and Afrova</p>
          </div>
          <button onClick={handleLogout} className="text-xs tracking-widest uppercase text-gray-500 hover:text-red-600 flex items-center gap-2">
            <LogOut size={16} /> Sign Out
          </button>
        </div>

        {loading ? (
          <p className="text-center text-gray-500 animate-pulse">Loading your secure trips...</p>
        ) : bookings.length === 0 ? (
          <div className="bg-white p-12 text-center border border-[#E5DFD3] shadow-sm">
            <Plane size={48} className="mx-auto text-[#C9A961] mb-4" />
            <h2 className="font-serif text-2xl text-[#4B2A48] mb-2">Your account is ready</h2>
            <p className="text-gray-600 mb-8">Your trips will appear here once you have accepted a proposal and paid your deposit. Until then, design your journey and see an instant estimate.</p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Link href="/bespoke" className="bg-[#4B2A48] text-white px-8 py-3 text-xs uppercase tracking-widest font-bold hover:bg-[#C9A961] hover:text-[#4B2A48] transition">Design my trip</Link>
              <Link href="/experiences" className="border border-[#4B2A48] text-[#4B2A48] px-8 py-3 text-xs uppercase tracking-widest font-bold hover:bg-[#4B2A48] hover:text-white transition">Explore Experiences</Link>
            </div>
            <p className="text-xs text-gray-500 mt-6">Already sent us an enquiry? Sign in with the same email address you used and it will link to this account. Questions? <a className="underline" href={whatsappLink('Hello, I have a question about my account.')} target="_blank" rel="noreferrer">WhatsApp us</a>.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {bookings.map((booking) => (
              <div key={booking.id} className="bg-white p-6 shadow-sm border border-[#E5DFD3] flex flex-col md:flex-row justify-between items-center gap-4">
                <div>
                  <div className="text-xs tracking-widest uppercase text-gray-500 mb-1">Ref: {booking.booking_ref}</div>
                  <div className="font-serif text-xl text-[#4B2A48]">{booking.customer_name}</div>
                  <div className="text-sm text-gray-600">Travel Date: {booking.travel_start}</div>
                  <div className="text-xs font-bold text-[#A3502F] mt-2 uppercase tracking-widest">{booking.payment_status}</div>
                </div>
                <div className="flex gap-3 w-full md:w-auto">
                  {/* Changed to route to the main Hub instead of the Itinerary */}
                  <Link href={`/portal/hub?ref=${booking.booking_ref}`} className="w-full md:w-auto flex justify-center items-center gap-2 bg-[#4B2A48] text-white px-6 py-3 text-xs uppercase tracking-widest hover:bg-[#C9A961] hover:text-[#4B2A48] transition">
                    Enter Portal <ArrowRight size={14} />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}

        {offers !== null && (
          <label className="mt-10 bg-white border border-[#E5DFD3] p-5 flex items-center justify-between gap-4 cursor-pointer">
            <span className="text-sm text-gray-700"><span className="block font-medium text-[#4B2A48]">Offers and travel ideas</span>Occasional emails with private offers. Emails about a booked trip always reach you.</span>
            <input type="checkbox" checked={offers} onChange={(e) => toggleOffers(e.target.checked)} className="w-5 h-5 accent-[#4B2A48] shrink-0" />
          </label>
        )}
      </div>
    </main>
  )
}
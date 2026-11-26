"use client"

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '../../utils/supabase'
import { Calendar, RefreshCw, Plane, MapPin, User, AlertTriangle, Printer, Edit2, Check } from 'lucide-react'
import { adminFetch } from '../../../lib/admin-fetch'

export default function DispatchBoard() {
  const router = useRouter()
  const [bookings, setBookings] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedDate, setSelectedDate] = useState<string>('')
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  
  // Inline Driver Edit State
  const [editingDriverId, setEditingDriverId] = useState<string | null>(null)
  const [newDriverName, setNewDriverName] = useState('')

  useEffect(() => {
    const today = new Date()
    const year = today.getFullYear()
    const month = String(today.getMonth() + 1).padStart(2, '0')
    const day = String(today.getDate()).padStart(2, '0')
    setSelectedDate(`${year}-${month}-${day}`)
  }, [])

  useEffect(() => {
    if (!selectedDate) return;
    let isActive = true

    async function initPage() {
      setLoading(true)
      try {
        const { data: { session }, error: authError } = await supabase.auth.getSession()
        if (authError) throw authError
        if (!session) { router.push('/admin/login'); return }

        const { data, error } = await supabase
          .from('supplier_bookings')
          .select(`
            id, access_token, service_date, supplier_name, service_description, pickup_time, driver_name, vehicle_plate, confirmation_number,
            quotations (
              bookings ( travel_start, customer_name, car_seats, dietary_needs ),
              enquiries ( arrival_flight, departure_flight, hotel_details )
            )
          `)
          .order('id', { ascending: true })
        
        if (error) throw error
        if (!isActive) return

        let mappedData = (data || []).map((item: any) => {
          const quotation = Array.isArray(item.quotations) ? item.quotations[0] : item.quotations;
          const booking = Array.isArray(quotation?.bookings) ? quotation.bookings[0] : quotation?.bookings;
          const enquiry = Array.isArray(quotation?.enquiries) ? quotation.enquiries[0] : quotation?.enquiries;
          
          return {
            id: item.id, token: item.access_token, service: item.service_description, pickup: item.pickup_time || '00:00',
            driver: item.driver_name, plate: item.vehicle_plate, ref: item.confirmation_number,
            clientName: booking?.customer_name, travelStart: item.service_date || booking?.travel_start, supplier: item.supplier_name,
            arrivalFlight: enquiry?.arrival_flight, departureFlight: enquiry?.departure_flight,
            hotel: enquiry?.hotel_details, carSeats: booking?.car_seats, dietary: booking?.dietary_needs
          }
        }).filter((item: any) => item.travelStart === selectedDate);

        // SMART FIX: Sort by pickup time chronologically!
        mappedData.sort((a, b) => (a.pickup || '00:00').localeCompare(b.pickup || '00:00'));

        if (isActive) setBookings(mappedData)
      } catch (error) {
        console.error("Error loading dispatch board:", error)
        if (isActive) setBookings([])
      } finally {
        if (isActive) setLoading(false)
      }
    }
    initPage()
    return () => { isActive = false }
  }, [router, selectedDate])

  async function handleUpdateTime(id: string, newTime: string) {
    setUpdatingId(id)
    try {
      const response = await adminFetch('/api/update-pickup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, pickup_time: newTime })
      })
      if (!response.ok) throw new Error('Failed to update pickup time')
      setBookings(prev => prev.map(b => b.id === id ? { ...b, pickup: newTime } : b))
    } catch (error) {
      console.error('Pickup update failed:', error)
      alert('Unable to update pickup time. Please try again.')
    } finally {
      setUpdatingId(null)
    }
  }

  // SMART ADDITION: Quick inline driver assignment
  async function handleAssignDriver(id: string) {
    if (!newDriverName.trim()) {
      setEditingDriverId(null)
      return
    }
    setUpdatingId(id)
    try {
      const response = await adminFetch('/api/update-driver', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, driver_name: newDriverName })
      })
      if (!response.ok) throw new Error('Failed to update driver')
      setBookings(prev => prev.map(b => b.id === id ? { ...b, driver: newDriverName } : b))
      setEditingDriverId(null)
      setNewDriverName('')
    } catch (error) {
      console.error('Driver update failed:', error)
      alert('Unable to assign driver. Note: Make sure /api/update-driver exists.')
    } finally {
      setUpdatingId(null)
    }
  }

  return (
    <div className="max-w-7xl mx-auto print:p-0">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8 print:hidden">
        <div>
          <h1 className="font-serif text-4xl text-[#1B4D3E]">Dispatch Board</h1>
          <p className="text-sm text-gray-500 mt-1">Daily transport manifest</p>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => window.print()} className="bg-white border border-[#E5DFD3] text-[#1B4D3E] p-3 shadow-sm hover:bg-gray-50 transition">
            <Printer size={20} />
          </button>
          <div className="flex items-center gap-4 bg-white p-3 border border-[#E5DFD3] shadow-sm">
            <Calendar className="text-[#C9A961]" size={20} />
            <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="border-none bg-transparent focus:outline-none text-[#1B4D3E] font-medium cursor-pointer" />
          </div>
        </div>
      </div>

      <div className="bg-white shadow-sm border border-[#E5DFD3] overflow-hidden print:shadow-none print:border-none">
        {loading ? (
          <div className="p-12 text-center text-gray-500 flex items-center justify-center gap-3"><RefreshCw className="animate-spin" size={20} /> Loading manifest...</div>
        ) : bookings.length === 0 ? (
          <div className="p-12 text-center text-gray-500"><p className="text-lg">No transports scheduled for this date.</p></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FAF7F0] border-b border-[#E5DFD3] text-xs tracking-widest uppercase text-[#3D8B8B] print:bg-gray-100">
                  <th className="p-4 font-medium">Time</th>
                  <th className="p-4 font-medium">Client & Alerts</th>
                  <th className="p-4 font-medium">Service / Flight</th>
                  <th className="p-4 font-medium">Pickup Location</th>
                  <th className="p-4 font-medium">Driver / Vehicle</th>
                </tr>
              </thead>
              <tbody className="text-sm text-[#4A4A4A] font-light">
                {bookings.map((b) => (
                  <tr key={b.id} className="border-b border-[#E5DFD3] hover:bg-[#FAF7F0] transition print:hover:bg-transparent">
                    
                    {/* CHRONOLOGICAL TIME COLUMN */}
                    <td className="p-4 w-32">
                      <div className="flex items-center gap-2">
                        <input 
                          type="time" 
                          defaultValue={b.pickup} 
                          onBlur={(e) => { if (e.target.value !== b.pickup) { handleUpdateTime(b.id, e.target.value); } }} 
                          className="border border-[#E5DFD3] p-2 rounded-sm text-sm font-bold text-[#1B4D3E] focus:outline-none focus:border-[#C9A961] bg-white w-full print:border-none print:p-0" 
                        />
                        {updatingId === b.id && <RefreshCw size={14} className="animate-spin text-[#C9A961]" />}
                      </div>
                    </td>

                    <td className="p-4">
                      <div className="font-medium text-[#1B4D3E] mb-1">{b.clientName || b.supplier || 'Partner service'}</div>
                      <div className="flex flex-col gap-1">
                        {b.carSeats && <div className="flex items-center gap-1 text-[10px] font-bold text-orange-700 bg-orange-100 px-2 py-0.5 rounded w-max"><AlertTriangle size={10} /> Car Seat: {b.carSeats}</div>}
                        {b.dietary && <div className="flex items-center gap-1 text-[10px] font-bold text-red-700 bg-red-100 px-2 py-0.5 rounded w-max"><AlertTriangle size={10} /> Diet: {b.dietary}</div>}
                      </div>
                    </td>

                    <td className="p-4">
                      <div className="font-medium">{b.service}</div>
                      <div className="text-xs text-gray-400 mb-2">Ref: {b.ref}</div>
                      {b.arrivalFlight && <div className="flex items-center gap-1 text-xs"><Plane size={12} className="text-blue-500"/> Arr: {b.arrivalFlight}</div>}
                      {b.departureFlight && <div className="flex items-center gap-1 text-xs mt-1"><Plane size={12} className="text-orange-500 rotate-180"/> Dep: {b.departureFlight}</div>}
                    </td>

                    <td className="p-4"><div className="flex items-center gap-1 text-xs"><MapPin size={14} className="text-[#C9A961]" /> {b.hotel || 'TBC'}</div></td>

                    {/* INLINE DRIVER ASSIGNMENT */}
                    <td className="p-4">
                      {editingDriverId === b.id ? (
                        <div className="flex items-center gap-2 print:hidden">
                          <input 
                            type="text" 
                            autoFocus
                            placeholder="Driver Name"
                            value={newDriverName}
                            onChange={(e) => setNewDriverName(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleAssignDriver(b.id)}
                            className="border border-[#C9A961] p-1.5 text-xs w-32 focus:outline-none"
                          />
                          <button onClick={() => handleAssignDriver(b.id)} className="bg-[#1B4D3E] text-white p-1.5 rounded-sm hover:bg-[#C9A961]"><Check size={14}/></button>
                        </div>
                      ) : b.driver ? (
                        <div>
                          <div className="flex items-center justify-between gap-4">
                            <div className="flex items-center gap-1 font-medium text-[#1B4D3E] group">
                              <User size={14}/> {b.driver}
                              <button onClick={() => { setEditingDriverId(b.id); setNewDriverName(b.driver); }} className="text-gray-300 hover:text-[#C9A961] print:hidden transition"><Edit2 size={12}/></button>
                            </div>
                            <button onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/driver/job/${b.token}`); alert("Magic link copied."); }} className="text-[10px] bg-[#C9A961] text-[#1B4D3E] px-2 py-1 rounded-sm hover:bg-[#b09552] transition font-bold uppercase tracking-wider print:hidden">Copy Link</button>
                          </div>
                          <div className="text-xs mt-1 bg-gray-100 px-2 py-0.5 rounded text-gray-600 inline-block">{b.plate || 'No Plate'}</div>
                        </div>
                      ) : (
                        <button onClick={() => { setEditingDriverId(b.id); setNewDriverName(''); }} className="text-xs text-orange-600 font-bold uppercase tracking-widest border border-orange-200 bg-orange-50 px-3 py-1.5 rounded-sm hover:bg-orange-100 transition flex items-center gap-1 w-max print:hidden">
                          <Edit2 size={12}/> Assign Driver
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
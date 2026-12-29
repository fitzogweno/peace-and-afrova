"use client"

import { useState } from 'react'
import Link from 'next/link'
import { Plane, Car, MapPin, Calendar, QrCode, ChevronRight, CheckCircle2 } from 'lucide-react'
import QRCode from 'react-qr-code'

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://peaceandafrova.com').replace(/\/$/, '')

export default function VIPPass({ booking, nextService }: { booking: any, nextService: any }) {
  const [isFlipped, setIsFlipped] = useState(false)

  // If no upcoming service is found, show a generic welcome pass
  const serviceTitle = nextService?.service_description || 'Welcome to Mauritius'
  const driverName = nextService?.driver_name || 'Assigned on arrival'
  const vehiclePlate = nextService?.vehicle_plate || 'TBC'
  const pickupTime = nextService?.pickup_time || 'TBC'
  
  return (
    <div className="w-full max-w-sm mx-auto perspective-1000">
      <div 
        className={`relative w-full transition-transform duration-700 preserve-3d cursor-pointer ${isFlipped ? 'rotate-y-180' : ''}`}
        onClick={() => setIsFlipped(!isFlipped)}
      >
        
        {/* FRONT OF PASS */}
        <div className="bg-[#4B2A48] text-white rounded-2xl shadow-2xl overflow-hidden backface-hidden border border-[#6B3F68]">
          {/* Header */}
          <div className="p-6 pb-4 flex justify-between items-start bg-gradient-to-r from-[#32193A] to-[#4B2A48]">
            <div>
              <div className="text-[10px] tracking-[0.2em] uppercase text-[#C9A961] font-bold mb-1">Peace & Afrova</div>
              <div className="font-serif text-xl">VIP Access Pass</div>
            </div>
            <div className="w-10 h-10 bg-white/10 rounded-full flex items-center justify-center">
              <Plane className="text-[#C9A961]" size={20} />
            </div>
          </div>

          {/* Body */}
          <div className="p-6">
            <div className="text-xs text-white/60 uppercase tracking-widest mb-1">Guest Name</div>
            <div className="font-medium text-lg mb-6">{booking.customer_name}</div>

            <div className="bg-white/10 rounded-xl p-4 mb-6 border border-white/10">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-8 h-8 rounded-full bg-[#C9A961]/20 flex items-center justify-center">
                  <Car className="text-[#C9A961]" size={16} />
                </div>
                <div>
                  <div className="text-[10px] text-white/60 uppercase tracking-widest">Next Service</div>
                  <div className="text-sm font-medium">{serviceTitle}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 mt-4">
                <div>
                  <div className="text-[10px] text-white/60 uppercase tracking-widest flex items-center gap-2">
                    Time 
                    {/* LIVE INDICATOR */}
                    <span className="flex h-1.5 w-1.5 relative">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-green-500"></span>
                    </span>
                  </div>
                  <div className="text-sm">{pickupTime}</div>
                </div>
                <div>
                  <div className="text-[10px] text-white/60 uppercase tracking-widest">Driver</div>
                  <div className="text-sm">{driverName}</div>
                </div>
              </div>
            </div>

            <div className="flex justify-between items-center border-t border-white/10 pt-4">
              <div>
                <div className="text-[10px] text-white/60 uppercase tracking-widest mb-1">Vehicle</div>
                <div className="font-mono text-sm">{vehiclePlate}</div>
              </div>
              <div className="bg-white p-1.5 rounded-sm">
                {nextService?.id ? (
                  // The driver scans this at pickup. The scan page needs the job id (voucherId); the old link carried only the booking reference and showed "Invalid Voucher Link".
                  <QRCode value={`${SITE}/driver/scan?voucherId=${encodeURIComponent(nextService.id)}&client=${encodeURIComponent(booking.customer_name || '')}`} size={40} />
                ) : (
                  <QrCode className="text-gray-300" size={40} />
                )}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="bg-[#32193A] p-3 text-center text-[10px] text-white/50 uppercase tracking-widest flex justify-between px-6">
            <span>Tap to flip</span>
            <span>Ref: {booking.booking_ref}</span>
          </div>
        </div>

        {/* BACK OF PASS */}
        <div className="absolute inset-0 bg-[#F5F0E6] text-[#1A1A1A] rounded-2xl shadow-2xl overflow-hidden backface-hidden rotate-y-180 border border-[#E5DFD3] flex flex-col">
           <div className="p-6 flex-1">
              <h3 className="font-serif text-2xl text-[#4B2A48] mb-4">Your Trip Details</h3>
              
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <MapPin className="text-[#C9A961] mt-0.5 shrink-0" size={18} />
                  <div>
                    <div className="text-xs text-gray-500 uppercase tracking-widest mb-0.5">Destination</div>
                    <div className="font-medium text-sm">{booking.destination || 'Mauritius'}</div>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Calendar className="text-[#C9A961] mt-0.5 shrink-0" size={18} />
                  <div>
                    <div className="text-xs text-gray-500 uppercase tracking-widest mb-0.5">Travel Dates</div>
                    <div className="font-medium text-sm">{booking.travel_start} - {booking.travel_end || 'TBC'}</div>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <CheckCircle2 className="text-[#C9A961] mt-0.5 shrink-0" size={18} />
                  <div>
                    <div className="text-xs text-gray-500 uppercase tracking-widest mb-0.5">Concierge</div>
                    <div className="font-medium text-sm">+230 5740 0125</div>
                  </div>
                </div>
              </div>
           </div>
           
           <div className="p-4 bg-white border-t border-[#E5DFD3]">
              <Link href={`/portal/itinerary?ref=${booking.booking_ref}`} className="flex items-center justify-between w-full bg-[#4B2A48] text-white px-4 py-3 rounded-lg text-xs uppercase tracking-widest font-bold">
                View Full Itinerary <ChevronRight size={16} />
              </Link>
           </div>
        </div>

      </div>
    </div>
  )
}
"use client"

import { useState, useEffect, Suspense } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, ArrowRight, CheckCircle, Accessibility, Sparkles } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { takeTurnstileToken } from '../../lib/turnstile-client'
import { buildEstimate, sanitizeInput, BUDGET_RANGES } from '../../lib/estimator'
import { errMsg } from '../../lib/errors'

function BespokeForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { currency, formatPrice } = useApp()

  const [step, setStep] = useState(1)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  
  const activityParam = searchParams.get('activity') || ''
  const totalSteps = 5

  const totalRanges = [150000, 250000, 500000, 1000000]

  const [formData, setFormData] = useState({
    destinations: [] as string[],
    journey_type: '',
    occasion: '',
    travel_start: '',
    duration: '',
    adults: '2',
    children: '0',
    child_ages: '',
    has_hotel: 'no',
    hotel_details: '',
    accommodation_type: '',
    hotel_budget: '',
    hotel_location: '',
    experiences: [] as string[],
    needs_transfers: false,
    needs_chauffeur: false,
    arrival_flight: '',
    departure_flight: '',
    dietary_requirements: '',
    mobility_requirements: '',
    accessibility_needs: [] as string[],
    accessibility_notes: '',
    name: '',
    email: '',
    phone: '',
    country: '',
    total_budget: '',
    contact_method: 'WhatsApp',
    privacy_consent: false
  })

  // 🧠 SMART PRE-FILL ENGINE
  useEffect(() => {
    const destParam = searchParams.get('destination')
    const typeParam = searchParams.get('journey_type')
    const durParam = searchParams.get('duration')
    const styleParam = searchParams.get('style')

    setFormData(prev => ({
      ...prev,
      destinations: destParam ? destParam.split(', ') : prev.destinations,
      journey_type: typeParam || prev.journey_type,
      duration: durParam ? durParam.replace(/\D/g, '') : prev.duration,
      accommodation_type: styleParam || prev.accommodation_type,
    }))
  }, [searchParams])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target
    if (type === 'checkbox') {
      const checked = (e.target as HTMLInputElement).checked
      setFormData(prev => ({ ...prev, [name]: checked }))
    } else {
      // A different style has different price bands, so a budget chosen for the old style is cleared.
      setFormData(prev => ({ ...prev, [name]: value, ...(name === 'accommodation_type' ? { hotel_budget: '' } : {}) }))
      if (name === 'accommodation_type') setNightly(null)
    }
  }

  const handleArrayToggle = (field: 'destinations' | 'experiences' | 'accessibility_needs', value: string) => {
    setFormData(prev => {
      const current = prev[field]
      const updated = current.includes(value) 
        ? current.filter(item => item !== value) 
        : [...current, value]
      return { ...prev, [field]: updated }
    })
  }

  const validateStep = (currentStep: number) => {
    setErrorMsg('')
    if (currentStep === 1) {
      if (formData.destinations.length === 0) return setErrorMsg("Please select at least one destination."), false
      if (!formData.travel_start) return setErrorMsg("Please provide an approximate travel date."), false
      if (formData.travel_start < new Date().toISOString().slice(0, 10)) return setErrorMsg("The travel date is in the past. Please choose a future date."), false
      const nights = Number(formData.duration)
      if (formData.duration !== '' && (!Number.isInteger(nights) || nights < 1 || nights > 60)) return setErrorMsg("Please enter the number of nights as a whole number from 1 to 60."), false
      const adults = Number(formData.adults), kids = Number(formData.children)
      if (!Number.isInteger(adults) || adults < 1 || adults > 30) return setErrorMsg("Please enter between 1 and 30 adults."), false
      if (!Number.isInteger(kids) || kids < 0 || kids > 30) return setErrorMsg("Please enter the number of children as a whole number, or 0."), false
      if (kids > 0) {
        const ages = (formData.child_ages.match(/\d+/g) || []).length
        if (ages !== kids) return setErrorMsg(`You have ${kids} child${kids === 1 ? '' : 'ren'}. Please give ${kids === 1 ? "the child's age" : `all ${kids} ages`}, for example "4 and 7".`), false
      }
    }
    if (currentStep === 5) {
      if (!formData.name || !formData.email || !formData.phone) return setErrorMsg("Please fill in all contact details."), false
      if (!formData.privacy_consent) return setErrorMsg("Please agree to the privacy policy."), false
    }
    return true
  }

  const nextStep = () => {
    if (validateStep(step)) setStep(prev => Math.min(prev + 1, totalSteps))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const prevStep = () => {
    setStep(prev => Math.max(prev - 1, 1))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // LIVE ESTIMATOR: the same function the server uses to prepare the draft quote (lib/estimator.ts), so the two always agree.
  // The nightly budget slider depends on the chosen style (BUDGET_RANGES in lib/estimator.ts), so the prices offered are realistic for it.
  const range = BUDGET_RANGES[formData.accommodation_type] || null
  const [nightly, setNightly] = useState<[number, number] | null>(null) // null until the guest moves the slider
  const setBudget = (lo: number, hi: number) => {
    if (!range) return
    setNightly([lo, hi])
    setFormData(prev => ({ ...prev, hotel_budget: `${formatPrice(lo)} - ${formatPrice(hi)}${hi >= range.max ? '+' : ''}` }))
  }
  const selections = {
    destinations: formData.destinations,
    nights: Number(formData.duration) || 7,
    adults: Number(formData.adults) || 1,
    children: Number(formData.children) || 0,
    hasHotel: formData.has_hotel === 'yes',
    accommodationStyle: formData.accommodation_type,
    nightlyMin: nightly && range ? nightly[0] : -1,
    nightlyMax: nightly && range ? nightly[1] : -1,
    experiences: formData.experiences,
    transfers: formData.needs_transfers,
    chauffeur: formData.needs_chauffeur,
  }
  const estimate = buildEstimate(sanitizeInput(selections))

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!validateStep(5)) return
    
    setIsSubmitting(true)

    const partySize = `${formData.adults} Adults, ${formData.children} Children`
    const selectedDestinations = formData.destinations.join(', ')
    
    let finalInterests = `JOURNEY TYPE: ${formData.journey_type || 'Not specified'} | OCCASION: ${formData.occasion || 'None'} | DURATION: ${formData.duration || 'TBC'} nights.\n`
    finalInterests += `EXPERIENCES: ${formData.experiences.join(', ') || 'None selected'}.\n`
    if (formData.children !== '0') finalInterests += `CHILDREN AGES: ${formData.child_ages || 'Not provided'}.\n`
    if (formData.arrival_flight) finalInterests += `FLIGHTS: Arr ${formData.arrival_flight} / Dep ${formData.departure_flight}.\n`
    finalInterests += `ARRANGEMENTS: ${formData.needs_transfers ? 'Needs Transfers. ' : ''}${formData.needs_chauffeur ? 'Needs Chauffeur. ' : ''}\n`
    
    if (formData.accessibility_needs.length > 0 || formData.accessibility_notes) {
      finalInterests += `\n--- INCLUSIVE JOURNEY REQUIREMENTS ---\n`
      if (formData.accessibility_needs.length > 0) finalInterests += `Needs: ${formData.accessibility_needs.join(', ')}\n`
      if (formData.accessibility_notes) finalInterests += `Notes: ${formData.accessibility_notes}\n`
    }

    finalInterests += `TOTAL BUDGET: ${formData.total_budget || 'Not specified'}.\n`
    finalInterests += `CONTACT VIA: ${formData.contact_method}.\n`
    if (formData.dietary_requirements) finalInterests += `DIETARY: ${formData.dietary_requirements}.\n`

    const payload = {
      name: formData.name,
      email: formData.email,
      phone: formData.phone,
      country: formData.country,
      party_size: partySize,
      travel_start: formData.travel_start,
      destination: selectedDestinations,
      interests: finalInterests,
      has_hotel: formData.has_hotel,
      hotel_details: formData.hotel_details,
      hotel_budget: formData.hotel_budget,
      hotel_location: formData.hotel_location,
      hotel_vibe: formData.accommodation_type, 
      product_interest: activityParam,
      
      // The server rebuilds the estimate from these choices (it never trusts a price sent from the browser)
      selections,
    }

    try {
      const res = await fetch('/api/enquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, turnstileToken: takeTurnstileToken() }),
      })

      const responseData = await res.json()

      if (res.ok) {
        router.push('/bespoke/thank-you')
      } else {
        setErrorMsg(responseData.error || 'Something went wrong. Please try again.')
        setIsSubmitting(false)
      }
    } catch (error) {
      setErrorMsg(`Network Error: ${errMsg(error)}`)
      setIsSubmitting(false)
    }
  }

  const CheckboxCard = ({ label, selected, onClick }: { label: string, selected: boolean, onClick: () => void }) => (
    <div onClick={onClick} className={`cursor-pointer border p-3 text-sm transition-all duration-200 flex items-center gap-3 ${selected ? 'border-[#1B4D3E] bg-[#F5F0E6] text-[#1B4D3E] font-medium' : 'border-[#E5DFD3] bg-white text-[#777777] hover:border-[#C9A961]'}`}>
      <div className={`w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 ${selected ? 'bg-[#1B4D3E] border-[#1B4D3E]' : 'border-[#E5DFD3]'}`}>
        {selected && <CheckCircle size={10} className="text-white" />}
      </div>
      {label}
    </div>
  )

  return (
    <main className="min-h-screen bg-[#F5F0E6] font-sans text-[#1A1A1A] pb-24">
      
      <nav className="bg-[#1B4D3E] px-6 py-6">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <Link href="/" className="text-white">
            <div className="text-xs tracking-[0.3em] uppercase opacity-90 font-light">Peace and Afrova</div>
            <div className="text-lg font-serif tracking-wider">Group Company Ltd</div>
          </Link>
          <Link href="/" className="text-xs tracking-widest uppercase text-white/70 hover:text-[#C9A961] transition-colors flex items-center gap-2">
            <ArrowLeft size={16} /> Return to Website
          </Link>
        </div>
      </nav>

      <section className="pt-16 pb-12 px-6">
        <div className="max-w-3xl mx-auto">
          
          <div className="text-center mb-12">
            <h1 className="font-serif text-4xl md:text-5xl text-[#1B4D3E] mb-4">Design Your Journey</h1>
            <div className="w-16 h-px bg-[#C9A961] mx-auto mb-6" />
            <p className="text-lg text-[#777777] font-light">Tell us what you dream of. We will architect the rest.</p>
          </div>

          {activityParam && step === 1 && (
            <div className="bg-white border border-[#C9A961] p-4 mb-8 text-center animate-in fade-in">
              <p className="text-sm text-[#1B4D3E]">You are enquiring about: <strong className="font-serif text-lg text-[#C9A961]">{activityParam}</strong></p>
            </div>
          )}

          <div className="mb-10">
            <div className="flex justify-between items-center relative mb-4">
              <div className="absolute top-1/2 left-0 right-0 h-px bg-[#E5DFD3] -z-10" />
              {[1, 2, 3, 4, 5].map((num) => (
                <div key={num} className="flex flex-col items-center bg-[#F5F0E6] px-2">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-colors duration-300 ${
                    step > num ? 'bg-[#1B4D3E] text-white' : 
                    step === num ? 'bg-[#1B4D3E] text-white ring-4 ring-[#1B4D3E]/10' : 
                    'bg-white border border-[#E5DFD3] text-[#777777]'
                  }`}>
                    {step > num ? <CheckCircle size={14} /> : `0${num}`}
                  </div>
                </div>
              ))}
            </div>
            <div className="text-center text-[10px] tracking-[0.2em] uppercase text-[#C9A961] font-bold">
              Step {step} of {totalSteps} · Displaying in {currency}
            </div>
          </div>

          {errorMsg && (
            <div className="bg-red-50 text-red-600 p-4 mb-8 border border-red-200 text-sm text-center font-medium animate-in fade-in">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="bg-white p-8 md:p-12 shadow-xl border border-[#E5DFD3]">
            
            {/* STEP 1: YOUR JOURNEY */}
            {step === 1 && (
              <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-500">
                <div>
                  <h2 className="font-serif text-2xl text-[#1B4D3E] mb-2">Where would you like to go?</h2>
                  <p className="text-sm text-[#777777] mb-4">Select all islands you wish to visit.</p>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    {['Mauritius', 'Seychelles', 'Reunion Island', 'Rodrigues'].map(dest => (
                      <CheckboxCard key={dest} label={dest} selected={formData.destinations.includes(dest)} onClick={() => handleArrayToggle('destinations', dest)} />
                    ))}
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-8 border-t border-[#E5DFD3] pt-8">
                  <div>
                    <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">What kind of journey?</label>
                    <select name="journey_type" value={formData.journey_type} onChange={handleChange} className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]">
                      <option value="">Select type...</option>
                      <option value="Luxury Escape">Luxury Escape</option>
                      <option value="Ultra-Luxury">Ultra-Luxury</option>
                      <option value="Romantic Getaway">Romantic Getaway</option>
                      <option value="Family Holiday">Family Holiday</option>
                      <option value="Adventure & Discovery">Adventure & Discovery</option>
                      <option value="Wellness Retreat">Wellness Retreat</option>
                      <option value="Inclusive">Inclusive Journey</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Special Occasion?</label>
                    <select name="occasion" value={formData.occasion} onChange={handleChange} className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]">
                      <option value="None">None / Standard Leisure</option>
                      <option value="Honeymoon">Honeymoon</option>
                      <option value="Anniversary">Anniversary</option>
                      <option value="Birthday">Birthday</option>
                      <option value="Proposal">Proposal</option>
                    </select>
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-8">
                  <div>
                    <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Approx. Arrival Date *</label>
                    <input required type="date" name="travel_start" value={formData.travel_start} onChange={handleChange} className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]" />
                  </div>
                  <div>
                    <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Duration (Nights)</label>
                    <input type="number" name="duration" value={formData.duration} onChange={handleChange} placeholder="e.g. 10" className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]" />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-8 border-t border-[#E5DFD3] pt-8">
                  <div>
                    <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Adults *</label>
                    <input required type="number" min="1" name="adults" value={formData.adults} onChange={handleChange} className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]" />
                  </div>
                  <div>
                    <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Children</label>
                    <input type="number" min="0" name="children" value={formData.children} onChange={handleChange} className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]" />
                  </div>
                </div>
                {Number(formData.children) > 0 && (
                  <div className="animate-in fade-in slide-in-from-top-2">
                    <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Children&apos;s Ages</label>
                    <input type="text" name="child_ages" value={formData.child_ages} onChange={handleChange} placeholder="e.g. 4 and 7" className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]" />
                  </div>
                )}
              </div>
            )}

            {/* STEP 2: YOUR STAY */}
            {step === 2 && (
              <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-500">
                <div>
                  <h2 className="font-serif text-2xl text-[#1B4D3E] mb-2">Where would you like to stay?</h2>
                  <p className="text-sm text-[#777777] mb-4">Tell us about your accommodation preferences.</p>
                </div>

                <div>
                  <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-3 font-bold">Do you already have a hotel booked? *</label>
                  <div className="grid grid-cols-2 gap-4">
                    <div onClick={() => setFormData({...formData, has_hotel: 'yes'})} className={`cursor-pointer border p-4 text-center ${formData.has_hotel === 'yes' ? 'border-[#1B4D3E] bg-[#F5F0E6]' : 'border-[#E5DFD3]'}`}>
                      <span className="font-bold text-sm">Yes, I have a booking</span>
                    </div>
                    <div onClick={() => setFormData({...formData, has_hotel: 'no'})} className={`cursor-pointer border p-4 text-center ${formData.has_hotel === 'no' ? 'border-[#1B4D3E] bg-[#F5F0E6]' : 'border-[#E5DFD3]'}`}>
                      <span className="font-bold text-sm">No, please recommend</span>
                    </div>
                  </div>
                </div>

                {formData.has_hotel === 'yes' ? (
                  <div className="animate-in fade-in">
                    <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Hotel Name & Location</label>
                    <input type="text" name="hotel_details" value={formData.hotel_details} onChange={handleChange} placeholder="e.g. Four Seasons, Anahita" className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]" />
                  </div>
                ) : (
                  <div className="space-y-6 animate-in fade-in">
                    <div>
                      <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Style of Accommodation</label>
                      <select name="accommodation_type" value={formData.accommodation_type} onChange={handleChange} className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]">
                        <option value="">Select style...</option>
                        <option value="5-Star Resort">5-Star Resort</option>
                        <option value="Boutique Hotel">Boutique Hotel</option>
                        <option value="Private Villa">Private Villa</option>
                        <option value="Eco-Lodge">Eco-Lodge</option>
                      </select>
                    </div>
                    <div className="grid md:grid-cols-2 gap-8">
                      <div>
                        <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Budget per Night ({currency})</label>
                        {!range ? (
                          <p className="text-sm text-gray-400 border-b border-[#E5DFD3] py-2">Choose a style first</p>
                        ) : (() => {
                          const lo = nightly ? nightly[0] : range.typicalLow
                          const hi = nightly ? nightly[1] : range.typicalHigh
                          const pct = (v: number) => ((v - range.min) / (range.max - range.min)) * 100
                          return (
                            <div>
                              <style>{`.bd-range{-webkit-appearance:none;appearance:none;background:transparent;pointer-events:none;position:absolute;left:0;right:0;top:0;height:24px;margin:0;width:100%}
.bd-range::-webkit-slider-thumb{-webkit-appearance:none;pointer-events:auto;height:22px;width:22px;border-radius:50%;background:#fff;border:2px solid #1B4D3E;cursor:pointer;box-shadow:0 1px 3px rgba(0,0,0,.2)}
.bd-range::-moz-range-thumb{pointer-events:auto;height:18px;width:18px;border-radius:50%;background:#fff;border:2px solid #1B4D3E;cursor:pointer}
.bd-range:focus-visible::-webkit-slider-thumb{outline:2px solid #C9A961;outline-offset:2px}`}</style>
                              <div className="relative h-6 mt-3">
                                <div className="absolute top-[10px] left-0 right-0 h-1 bg-[#E5DFD3] rounded" />
                                <div className="absolute top-[10px] h-1 bg-[#C9A961]/40 rounded" style={{ left: `${pct(range.typicalLow)}%`, right: `${100 - pct(range.typicalHigh)}%` }} />
                                <div className="absolute top-[10px] h-1 bg-[#1B4D3E] rounded" style={{ left: `${pct(lo)}%`, right: `${100 - pct(hi)}%` }} />
                                <input type="range" aria-label="Minimum budget per night" className="bd-range" min={range.min} max={range.max} step={range.step} value={lo} onChange={e => setBudget(Math.min(Number(e.target.value), hi - range.step), hi)} />
                                <input type="range" aria-label="Maximum budget per night" className="bd-range" min={range.min} max={range.max} step={range.step} value={hi} onChange={e => setBudget(lo, Math.max(Number(e.target.value), lo + range.step))} />
                              </div>
                              <div className="flex justify-between gap-3 mt-4 text-sm">
                                <div className="border border-[#E5DFD3] px-3 py-2 flex-1"><div className="text-[9px] tracking-widest uppercase text-gray-500">Minimum</div>{formatPrice(lo)}</div>
                                <div className="border border-[#E5DFD3] px-3 py-2 flex-1"><div className="text-[9px] tracking-widest uppercase text-gray-500">Maximum</div>{formatPrice(hi)}{hi >= range.max ? '+' : ''}</div>
                              </div>
                              <p className="text-[10px] text-gray-500 mt-2">
                                {nightly ? 'Per room per night' : 'Drag to set your budget. Per room per night'}{formData.accommodation_type === 'Private Villa' ? ' (whole villa)' : ''}. The gold band is the usual range for a {formData.accommodation_type.toLowerCase()} in Mauritius ({formatPrice(range.typicalLow)} to {formatPrice(range.typicalHigh)}).
                              </p>
                            </div>
                          )
                        })()}
                      </div>
                      <div>
                        <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Preferred Coast</label>
                        <select name="hotel_location" value={formData.hotel_location} onChange={handleChange} className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]">
                          <option value="">Any location</option>
                          <option value="North">North Coast</option>
                          <option value="West">West Coast</option>
                          <option value="East">East Coast</option>
                          <option value="South">South Coast</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* STEP 3: EXPERIENCES */}
            {step === 3 && (
              <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-500">
                <div>
                  <h2 className="font-serif text-2xl text-[#1B4D3E] mb-2">What would make this journey special?</h2>
                  <p className="text-sm text-[#777777] mb-6">Select the experiences you would love to include.</p>
                </div>
                
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {['Ocean & Sailing', 'Nature & Adventure', 'Gastronomy', 'Culture & Heritage', 'Wellness & Spa', 'Private Experiences', 'Helicopter Tours', 'Golf', 'Celebrations'].map(exp => (
                    <CheckboxCard key={exp} label={exp} selected={formData.experiences.includes(exp)} onClick={() => handleArrayToggle('experiences', exp)} />
                  ))}
                </div>
              </div>
            )}

            {/* STEP 4: ARRANGEMENTS */}
            {step === 4 && (
              <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-500">
                <div>
                  <h2 className="font-serif text-2xl text-[#1B4D3E] mb-2">The practical details.</h2>
                  <p className="text-sm text-[#777777] mb-6">Let us know how we can smooth your arrival.</p>
                </div>

                <div className="space-y-4">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" name="needs_transfers" checked={formData.needs_transfers} onChange={handleChange} className="w-5 h-5 accent-[#1B4D3E]" />
                    <span className="text-sm font-medium text-[#1B4D3E]">I require Airport Transfers</span>
                  </label>
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" name="needs_chauffeur" checked={formData.needs_chauffeur} onChange={handleChange} className="w-5 h-5 accent-[#1B4D3E]" />
                    <span className="text-sm font-medium text-[#1B4D3E]">I require a Private Chauffeur during my stay</span>
                  </label>
                </div>

                <div className="grid md:grid-cols-2 gap-8 pt-6 border-t border-[#E5DFD3]">
                  <div>
                    <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Arrival Flight (Optional)</label>
                    <input type="text" name="arrival_flight" value={formData.arrival_flight} onChange={handleChange} placeholder="e.g. MK015" className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]" />
                  </div>
                  <div>
                    <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Departure Flight (Optional)</label>
                    <input type="text" name="departure_flight" value={formData.departure_flight} onChange={handleChange} placeholder="e.g. MK016" className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]" />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Dietary Requirements</label>
                  <input type="text" name="dietary_requirements" value={formData.dietary_requirements} onChange={handleChange} placeholder="e.g. Vegan, Nut allergy, Halal" className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]" />
                </div>

                <div className="bg-[#FAF7F0] border border-[#C9A961] p-6 mt-8">
                  <h3 className="font-serif text-xl text-[#1B4D3E] mb-2 flex items-center gap-2">
                    <Accessibility size={20} className="text-[#C9A961]" /> Inclusive Travel Requirements
                  </h3>
                  <p className="text-xs text-[#777777] mb-4">Please help us understand any specific accessibility or support requirements you or your party may have.</p>
                  
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
                    {['Mobility / wheelchair access', 'Reduced mobility', 'Visual impairment', 'Hearing impairment', 'Neurodiversity / sensory', 'Age-related assistance', 'Travelling with a carer', 'Other requirements'].map(need => (
                      <CheckboxCard key={need} label={need} selected={formData.accessibility_needs.includes(need)} onClick={() => handleArrayToggle('accessibility_needs', need)} />
                    ))}
                  </div>

                  <div>
                    <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">What would help us make your journey comfortable, enjoyable and stress-free?</label>
                    <textarea name="accessibility_notes" value={formData.accessibility_notes} onChange={handleChange} rows={3} placeholder="e.g. We require a roll-in shower and a vehicle with a ramp..." className="w-full border border-[#E5DFD3] p-3 text-sm focus:outline-none focus:border-[#C9A961] bg-white resize-none"></textarea>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 5: GET ACQUAINTED */}
            {step === 5 && (
              <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-500">
                <div>
                  <h2 className="font-serif text-2xl text-[#1B4D3E] mb-2">Let&apos;s get acquainted.</h2>
                  <p className="text-sm text-[#777777] mb-6">How can we prepare your proposal?</p>
                </div>

                <div>
                  <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Approximate Total Budget ({currency})</label>
                  <select name="total_budget" value={formData.total_budget} onChange={handleChange} className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]">
                    <option value="">Select budget range...</option>
                    <option value={`${formatPrice(totalRanges[0])} - ${formatPrice(totalRanges[1])}`}>{formatPrice(totalRanges[0])} - {formatPrice(totalRanges[1])}</option>
                    <option value={`${formatPrice(totalRanges[1])} - ${formatPrice(totalRanges[2])}`}>{formatPrice(totalRanges[1])} - {formatPrice(totalRanges[2])}</option>
                    <option value={`${formatPrice(totalRanges[2])} - ${formatPrice(totalRanges[3])}`}>{formatPrice(totalRanges[2])} - {formatPrice(totalRanges[3])}</option>
                    <option value={`${formatPrice(totalRanges[3])}+`}>{formatPrice(totalRanges[3])}+</option>
                  </select>
                </div>

                <div className="grid md:grid-cols-2 gap-8 pt-6 border-t border-[#E5DFD3]">
                  <div>
                    <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Full Name *</label>
                    <input required type="text" name="name" value={formData.name} onChange={handleChange} className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]" />
                  </div>
                  <div>
                    <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Email Address *</label>
                    <input required type="email" name="email" value={formData.email} onChange={handleChange} className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]" />
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-8">
                  <div>
                    <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">WhatsApp / Phone *</label>
                    <input required type="tel" name="phone" value={formData.phone} onChange={handleChange} placeholder="+230 ..." className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]" />
                  </div>
                  <div>
                    <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Country of Residence</label>
                    <input type="text" name="country" value={formData.country} onChange={handleChange} className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]" />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] tracking-widest uppercase text-[#1B4D3E] mb-2 font-bold">Preferred Contact Method</label>
                  <select name="contact_method" value={formData.contact_method} onChange={handleChange} className="w-full border-b border-[#E5DFD3] bg-transparent py-2 text-sm focus:outline-none focus:border-[#C9A961]">
                    <option value="WhatsApp">WhatsApp</option>
                    <option value="Email">Email</option>
                    <option value="Telephone Call">Telephone Call</option>
                  </select>
                </div>

                <div className="pt-4 border-t border-[#E5DFD3]">
                  <label className="flex items-start gap-3 cursor-pointer group">
                    <input required type="checkbox" name="privacy_consent" checked={formData.privacy_consent} onChange={handleChange} className="mt-1 w-5 h-5 accent-[#1B4D3E]" />
                    <span className="text-xs text-[#777777] leading-relaxed group-hover:text-[#1A1A1A] transition-colors">
                      I consent to Peace & Afrova processing my personal information to design and propose my travel itinerary, in accordance with the <Link href="/policies/privacy" className="text-[#1B4D3E] underline">Privacy Policy</Link>.
                    </span>
                  </label>
                </div>

                {/* LIVE ESTIMATOR PANEL */}
                <div className="bg-[#FAF7F0] border border-[#C9A961] p-6 mt-8 shadow-inner animate-in zoom-in-95 duration-300">
                  <div className="flex items-center gap-2 mb-2">
                    <Sparkles className="text-[#C9A961]" size={18} />
                    <span className="text-xs text-[#1B4D3E] uppercase tracking-widest font-bold">Instant Estimate</span>
                  </div>
                  <div className="flex justify-between items-end">
                    <div className="text-sm text-gray-600 font-light">Based on your selections</div>
                    <div className="text-right">
                      <div className="text-3xl font-serif text-[#1B4D3E]">{formatPrice(estimate.low)} to {formatPrice(estimate.high)}</div>
                      <div className="text-[10px] text-gray-500 mt-1">Midpoint {formatPrice(estimate.total)} incl. VAT</div>
                    </div>
                  </div>
                  {estimate.lines.length > 0 && (
                    <ul className="mt-4 pt-4 border-t border-[#E5DFD3] space-y-1 text-xs text-[#4A4A4A]">
                      {estimate.lines.map(l => (
                        <li key={l.key} className="flex justify-between gap-4">
                          <span>{l.label}</span>
                          <span className="font-medium text-[#1B4D3E] whitespace-nowrap">{formatPrice(l.qty * l.unit)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {estimate.notes.map(n => <p key={n} className="text-[10px] text-gray-500 mt-2">{n}</p>)}
                  <p className="text-[10px] text-gray-500 italic text-right mt-2">
                    * This is a preliminary estimate. Your Journey Designer will refine this into a final quotation, keeping everything you selected.
                  </p>
                </div>
              </div>
            )}

            {step > 1 && step < totalSteps && (
              <div className="mt-8 flex items-center justify-between bg-[#FAF7F0] border border-[#E5DFD3] px-4 py-3 text-xs">
                <span className="uppercase tracking-widest text-[#1B4D3E] font-bold flex items-center gap-2"><Sparkles size={14} className="text-[#C9A961]" /> Running estimate</span>
                <span className="font-serif text-base text-[#1B4D3E]">{formatPrice(estimate.low)} to {formatPrice(estimate.high)}</span>
              </div>
            )}

            <div className="mt-10 pt-6 border-t border-[#E5DFD3] flex justify-between items-center">
              {step > 1 ? (
                <button type="button" onClick={prevStep} className="text-xs tracking-widest uppercase text-[#777777] hover:text-[#1B4D3E] transition font-bold flex items-center gap-2">
                  <ArrowLeft size={16} /> Back
                </button>
              ) : (
                <div></div>
              )}

              {step < totalSteps ? (
                <button type="button" onClick={nextStep} className="bg-[#1B4D3E] text-white px-8 py-3 text-xs tracking-widest uppercase font-bold hover:bg-[#C9A961] hover:text-[#1B4D3E] transition flex items-center gap-2">
                  Continue <ArrowRight size={16} />
                </button>
              ) : (
                <button type="submit" disabled={isSubmitting} className="bg-[#C9A961] text-[#1B4D3E] px-10 py-3 text-xs tracking-widest uppercase font-bold hover:bg-[#1B4D3E] hover:text-white transition disabled:opacity-50">
                  {isSubmitting ? 'Submitting...' : 'Submit Enquiry'}
                </button>
              )}
            </div>

          </form>
        </div>
      </section>
    </main>
  )
}

export default function BespokePage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-[#F5F0E6] text-[#1B4D3E]">Loading...</div>}>
      <BespokeForm />
    </Suspense>
  )
}
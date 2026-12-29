"use client"

import { useState, useEffect, Suspense } from 'react'
import Link from 'next/link'
import { ArrowLeft, Plus, Trash2, Printer, Save, Percent, Send, Gift, FileText, ShieldAlert } from 'lucide-react'
import { useSearchParams, useRouter } from 'next/navigation'
import { supabase } from '../../utils/supabase'
import { useApp } from '../../context/AppContext'
import { adminFetch } from '../../../lib/admin-fetch'
import { parseBrief, endDateFor } from '../../../lib/brief'

function BuilderContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const enquiryId = searchParams.get('id') || ''
  const { rates } = useApp()

  const [customerName, setCustomerName] = useState('Loading...')
  const [customerEmail, setCustomerEmail] = useState('')
  const [travelDate, setTravelDate] = useState('')
  const [travelEnd, setTravelEnd] = useState('') // last day of the trip; drives the Trips board ("travelling", "finished")
  const [enquiryDetails, setEnquiryDetails] = useState<any>(null)
  const [endFromBrief, setEndFromBrief] = useState(false) // true while the end date still comes from the guest's nights
  const [isSaving, setIsSaving] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [savedRef, setSavedRef] = useState('')
  const [guestRequest, setGuestRequest] = useState('') // set while the guest's tailor request is still open
  const [today, setToday] = useState('')
  useEffect(() => { setToday(new Date().toLocaleDateString()) }, [])
  
  const [catalog, setCatalog] = useState<any[]>([])
  const [selectedServiceId, setSelectedServiceId] = useState('')
  const [discountPercent, setDiscountPercent] = useState<number>(0)
  const [quoteCurrency, setQuoteCurrency] = useState('MUR')
  
  const [policyType, setPolicyType] = useState<'standard' | 'aviation'>('standard')

  // Default to an empty line if nothing is loaded
  const [items, setItems] = useState([{ id: 1, desc: '', pax: 1, cost: 0, sell: 0 }])

  useEffect(() => {
    async function initPage() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.push('/admin/login')
        return
      }

      if (!enquiryId) return
      
      // 1. Fetch Client Data
      const { data: clientData } = await supabase
        .from('enquiries')
        .select(`travel_start, party_size, interests, has_hotel, hotel_details, hotel_budget, hotel_location, hotel_vibe, customers (full_name, email)`)
        .eq('id', enquiryId)
        .single()
      
      if (clientData) {
        setEnquiryDetails(clientData)
        setCustomerName((clientData as unknown as { customers: { full_name: string; email: string } }).customers.full_name)
        setCustomerEmail((clientData as unknown as { customers: { full_name: string; email: string } }).customers.email)
        setTravelDate(clientData.travel_start)
        // Older enquiries have no saved end date: work it out from the nights in the brief so you only confirm it.
        const auto = endDateFor(clientData.travel_start, parseBrief(clientData.interests).nights)
        if (auto) { setTravelEnd(prev => prev || auto); setEndFromBrief(true) }
      }

      // 2. Fetch Services Catalog
      const { data: serviceData } = await supabase.from('services').select('*').order('category', { ascending: true })
      if (serviceData) setCatalog(serviceData)

      // 🧠 3. CHECK FOR EXISTING DRAFT QUOTE
      const { data: draftData } = await supabase
        .from('quotations')
        .select(`id, booking_ref, quote_status, currency, counter_offer_status, amendment_request, travel_end, quotation_items (*)`)
        .eq('enquiry_id', enquiryId)
        .in('quote_status', ['Draft', 'Sent'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (draftData) {
        setSavedRef(draftData.booking_ref)
        if (draftData.travel_end) { setTravelEnd(draftData.travel_end); setEndFromBrief(false) }
        if (draftData.counter_offer_status === 'Pending') setGuestRequest(draftData.amendment_request || 'The guest asked for changes.')
        if (draftData.currency) setQuoteCurrency(draftData.currency)
        if (draftData.quotation_items && draftData.quotation_items.length > 0) {
          const mappedItems = draftData.quotation_items.map((item: any) => ({
            id: item.id,
            desc: item.description,
            pax: item.pax,
            cost: item.supplier_cost,
            sell: item.sell_price
          }))
          setItems(mappedItems)
        }
      }
    }
    initPage()
  }, [enquiryId, router])

  const handleAddFromCatalog = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const serviceId = e.target.value
    if (!serviceId) return
    const service = catalog.find(s => s.id === serviceId)
    if (service) {
      setItems([...items, { id: Date.now(), desc: `${service.name}`, pax: 1, cost: service.net_cost, sell: service.sell_price }])
      
      if (service.name.toLowerCase().includes('helicopter')) {
        setPolicyType('aviation')
      }
    }
    setSelectedServiceId('')
  }

  const addItem = () => setItems([...items, { id: Date.now(), desc: '', pax: 1, cost: 0, sell: 0 }])
  const removeItem = (id: number) => {
    const line = items.find(item => item.id === id)
    if (line && line.desc.trim() && !window.confirm(`Remove "${line.desc}" from this quote? The client may have chosen it.`)) return
    setItems(items.filter(item => item.id !== id))
  }
  const updateItem = (id: number, field: string, value: any) => setItems(items.map(item => item.id === id ? { ...item, [field]: value } : item))

  const rawSubtotal = items.reduce((acc, item) => acc + (item.sell * item.pax), 0)
  const discountAmount = rawSubtotal * (discountPercent / 100)
  const discountedSubtotal = rawSubtotal - discountAmount
  const vat = discountedSubtotal * 0.15
  const totalMUR = discountedSubtotal + vat

  const currentRate = rates[quoteCurrency] || 1

  // What the guest picked, read from the brief, checked against the lines now in the quote.
  const chosen: { label: string; match: string }[] = []
  const brief = enquiryDetails?.interests || ''
  const expLine = brief.match(/EXPERIENCES:\s*([^\n]*)/i)?.[1] || ''
  expLine.replace(/\.$/, '').split(',').map((x: string) => x.trim()).filter((x: string) => x && !/^none selected/i.test(x)).forEach((x: string) => chosen.push({ label: x, match: x.split(/[ &]+/)[0] }))
  if (/Needs Transfers/i.test(brief)) chosen.push({ label: 'Airport transfers', match: 'transfer' })
  if (/Needs Chauffeur/i.test(brief)) chosen.push({ label: 'Private chauffeur', match: 'chauffeur' })
  if (enquiryDetails && enquiryDetails.has_hotel !== 'yes') chosen.push({ label: `Accommodation${enquiryDetails.hotel_vibe ? ` (${enquiryDetails.hotel_vibe})` : ''}`, match: 'accommodation' })
  const inQuote = (m: string) => items.some(it => it.desc.toLowerCase().includes(m.toLowerCase()))

  // Pre-send checks. 'error' blocks sending, 'warn' asks you to confirm once.
  const briefNights = parseBrief(enquiryDetails?.interests).nights
  const todayISO = new Date().toISOString().slice(0, 10)
  const dayDiff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)
  const named = items.filter(it => it.desc.trim())
  const checks: { level: 'error' | 'warn'; text: string }[] = []
  if (named.length === 0 || rawSubtotal <= 0) checks.push({ level: 'error', text: 'The quote has no priced lines.' })
  const unpriced = named.filter(it => !(it.sell > 0))
  if (unpriced.length) checks.push({ level: 'error', text: `${unpriced.length} line${unpriced.length === 1 ? ' has' : 's have'} no price: ${unpriced.slice(0, 2).map(it => it.desc).join(', ')}${unpriced.length > 2 ? ', ...' : ''}.` })
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) checks.push({ level: 'error', text: "The guest's email address looks invalid." })
  if (travelDate && travelEnd && travelEnd < travelDate) checks.push({ level: 'error', text: 'The trip end date is before the start date.' })
  if (!travelEnd) checks.push({ level: 'warn', text: 'No trip end date. The trip will be assumed to last 7 days.' })
  if (travelDate && travelEnd && briefNights && dayDiff(travelDate, travelEnd) !== briefNights) checks.push({ level: 'warn', text: `The dates give ${dayDiff(travelDate, travelEnd)} nights but the guest asked for ${briefNights}.` })
  if (travelDate && travelDate < todayISO) checks.push({ level: 'warn', text: 'The travel start date is in the past.' })
  else if (travelDate && dayDiff(todayISO, travelDate) <= 7) checks.push({ level: 'warn', text: `Travel starts in ${dayDiff(todayISO, travelDate)} day${dayDiff(todayISO, travelDate) === 1 ? '' : 's'}. Confirm availability first.` })
  const missing = chosen.filter(c => !inQuote(c.match))
  if (missing.length) checks.push({ level: 'warn', text: `Not in the quote: ${missing.map(c => c.label).join(', ')}.` })
  // Quantities that do not fit the party are the commonest slip: 10 travellers priced for 2 guests, or 10 rooms for 2 people.
  const partyMatch = String(enquiryDetails?.party_size || '').match(/(\d+)\s*Adults?,\s*(\d+)\s*Child/i)
  const partyCount = partyMatch ? Number(partyMatch[1]) + Number(partyMatch[2]) : 0
  if (partyCount > 0) {
    const perHead = named.filter(it => /per traveller|per person|per guest/i.test(it.desc) && it.pax !== partyCount)
    if (perHead.length) checks.push({ level: 'warn', text: `Per-person lines do not match the ${partyCount} travellers: ${perHead.slice(0, 2).map(it => `${it.desc} (x${it.pax})`).join(', ')}.` })
    named.filter(it => /accommodation|room|villa/i.test(it.desc) && /night/i.test(it.desc)).forEach(it => {
      const m = it.desc.match(/(\d+)\s*nights?\s*x\s*(\d+)\s*(?:rooms?|villas?)/i)
      if (!m) return
      const nightsN = Number(m[1]), roomsN = Number(m[2])
      if (roomsN > partyCount) checks.push({ level: 'error', text: `Accommodation has ${roomsN} rooms for only ${partyCount} guest${partyCount === 1 ? '' : 's'}.` })
      else if (it.pax !== nightsN * roomsN) checks.push({ level: 'warn', text: `Accommodation says ${nightsN} nights x ${roomsN} rooms but the quantity is ${it.pax}.` })
    })
  }
  const dupVat = named.filter(it => /\b(incl\.?|including|plus|\+)\s*vat\b|\bvat\b/i.test(it.desc))
  if (dupVat.length) checks.push({ level: 'warn', text: `Line text mentions VAT (${dupVat[0].desc}). Prices here are before VAT and 15% is added once at the bottom, so check the amount is not already VAT-inclusive.` })
  const below = named.filter(it => it.cost > 0 && it.sell > 0 && it.sell < it.cost)
  if (below.length) checks.push({ level: 'warn', text: `Priced below cost: ${below.slice(0, 2).map(it => it.desc).join(', ')}.` })
  const noCost = named.filter(it => it.sell > 0 && !(it.cost > 0))
  if (noCost.length) checks.push({ level: 'warn', text: `${noCost.length} line${noCost.length === 1 ? ' has' : 's have'} no supplier cost, so the margin cannot be checked.` })
  const totalCost = named.reduce((a, it) => a + (it.cost || 0) * it.pax, 0)
  if (noCost.length === 0 && discountedSubtotal > 0 && totalCost > 0 && (discountedSubtotal - totalCost) / discountedSubtotal < 0.1) checks.push({ level: 'warn', text: `Margin is only ${Math.round(((discountedSubtotal - totalCost) / discountedSubtotal) * 100)}% after the discount.` })

  const formatPrice = (amountInMUR: number) => {
    if (quoteCurrency === 'MUR') return `Rs ${amountInMUR.toLocaleString()}`
    const converted = amountInMUR * currentRate
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: quoteCurrency, maximumFractionDigits: 0 }).format(converted)
  }

  // Saves the quote and returns its client reference, or null if it failed. Used by Save and by Confirm and send.
  async function persist(): Promise<string | null> {
    const res = await adminFetch('/api/quote', {
      method: 'POST',
      body: JSON.stringify({
        enquiry_id: enquiryId,
        travel_start: travelDate,
        travel_end: travelEnd || null,
        subtotal: discountedSubtotal,
        vat,
        total: totalMUR,
        currency: quoteCurrency,
        exchange_rate: currentRate,
        items,
        existing_ref: savedRef // Pass the draft ref if it exists
      })
    })
    if (!res.ok) return null
    const data = await res.json()
    setSavedRef(data.ref)
    return data.ref as string
  }

  async function handleSave() {
    setIsSaving(true)
    const ref = await persist()
    if (ref) alert(`Proforma Invoice saved! Reference: ${ref}`)
    else alert('Failed to save quote.')
    setIsSaving(false)
  }

  // Sends the saved quote. Returns true when the email went out.
  async function sendRef(ref: string, quiet: boolean): Promise<boolean> {
    const res = await adminFetch('/api/send-quote', {
      method: 'POST',
      body: JSON.stringify({ quoteRef: ref, clientEmail: customerEmail, clientName: customerName, currency: quoteCurrency, language: 'EN' })
    })
    if (!res.ok) { alert('Failed to send email.'); return false }
    const j = await res.json().catch(() => ({}))
    if (j.tailored) { setGuestRequest(''); alert(`Tailored proposal sent to ${customerEmail}. Their request is now closed and they were alerted.`) }
    else if (!quiet) alert(`Proforma Invoice successfully sent to ${customerEmail}!`)
    return true
  }

  async function handleSendEmail() {
    if (!savedRef || savedRef.startsWith('DRAFT-')) return alert("Please press Save first. Saving gives the quote the reference the client's link needs.")
    setIsSending(true)
    await sendRef(savedRef, false)
    setIsSending(false)
  }

  // One step: check, save, send. Blocks on errors, asks once when there are warnings.
  async function handleConfirmAndSend() {
    const errors = checks.filter(c => c.level === 'error')
    const warns = checks.filter(c => c.level === 'warn')
    if (errors.length) return alert('Fix these before sending:\n\n' + errors.map(c => '- ' + c.text).join('\n'))
    const summary = `Send this quote to ${customerName} (${customerEmail})?\nTotal ${formatPrice(totalMUR)} incl. VAT.`
    const msg = warns.length ? `${summary}\n\nCheck first:\n${warns.map(c => '- ' + c.text).join('\n')}\n\nSend anyway?` : summary
    if (!window.confirm(msg)) return
    setIsSending(true)
    const ref = await persist()
    if (!ref) { alert('The quote could not be saved, so nothing was sent.'); setIsSending(false); return }
    if (await sendRef(ref, true)) alert(`Sent to ${customerEmail}. Reference ${ref}.`)
    setIsSending(false)
  }

  return (
    <div className="min-h-screen bg-[#F5F0E6] flex flex-col font-sans text-[#1A1A1A]">
      <nav className="bg-[#4B2A48] text-white px-6 py-4 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-6">
          <Link href="/admin" className="hover:text-[#C9A961] transition"><ArrowLeft size={20} /></Link>
          <div>
            <div className="text-xs tracking-[0.2em] uppercase text-[#C9A961]">Proforma Invoice Builder</div>
            <div className="font-serif text-lg whitespace-nowrap">Client: {customerName}</div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          
          <div className="flex items-center gap-2 bg-[#32193A] border border-[#C9A961] rounded-sm px-3 py-1">
            <span className="text-[10px] uppercase tracking-widest text-[#C9A961]">Terms:</span>
            <select value={policyType} onChange={(e) => setPolicyType(e.target.value as any)} className="bg-transparent text-white text-sm focus:outline-none cursor-pointer">
              <option value="standard" className="text-black">Standard Luxury</option>
              <option value="aviation" className="text-black">Aviation / Premium</option>
            </select>
          </div>

          <div className="flex items-center gap-2 bg-[#32193A] border border-[#C9A961] rounded-sm px-3 py-1">
            <select value={quoteCurrency} onChange={(e) => setQuoteCurrency(e.target.value)} className="bg-transparent text-white text-sm focus:outline-none cursor-pointer">
              <option value="MUR" className="text-black">MUR (Rs)</option>
              <option value="USD" className="text-black">USD ($)</option>
              <option value="EUR" className="text-black">EUR (€)</option>
              <option value="GBP" className="text-black">GBP (£)</option>
            </select>
          </div>
          <button onClick={handleSave} disabled={isSaving} style={{ backgroundColor: 'transparent', color: '#fff', border: '1px solid #C9A961' }} className="flex items-center gap-2 bg-[#C9A961] text-[#4B2A48] px-4 py-2 whitespace-nowrap text-sm font-medium hover:bg-white transition disabled:opacity-50"><Save size={16} /> {isSaving ? 'Saving...' : 'Save'}</button>
          <button onClick={handleSendEmail} disabled={isSending || !savedRef || savedRef.startsWith('DRAFT-')} className="flex items-center gap-2 bg-[#A3502F] text-white px-4 py-2 whitespace-nowrap text-sm font-medium hover:bg-[#8A4125] transition disabled:opacity-50"><Send size={16} /> {isSending ? 'Sending...' : 'Send to Client'}</button>
          <button onClick={handleConfirmAndSend} disabled={isSending || isSaving} style={{ backgroundColor: '#C9A961', color: '#4B2A48', border: '1px solid #C9A961' }} className="flex items-center gap-2 bg-white text-[#4B2A48] px-4 py-2 whitespace-nowrap text-sm font-bold hover:bg-[#C9A961] transition disabled:opacity-50"><Send size={16} /> {isSending ? 'Sending...' : 'Confirm & Send'}</button>
          <button onClick={() => window.print()} className="flex items-center gap-2 border border-white/30 text-white px-4 py-2 whitespace-nowrap text-sm font-medium hover:bg-white/10 transition"><Printer size={16} /> Print</button>
        </div>
      </nav>
      {enquiryDetails && <div className={`print:hidden border-b px-6 py-3 text-sm ${checks.some(c => c.level === 'error') ? 'bg-red-50 border-red-200 text-red-900' : checks.length ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-green-50 border-green-200 text-green-900'}`} role="status" aria-live="polite">
        {checks.length === 0 ? (
          <span><strong>Ready to send.</strong> Prices, dates and the guest&apos;s choices all check out. Press Confirm &amp; Send.</span>
        ) : (
          <div>
            <strong>{checks.some(c => c.level === 'error') ? 'Fix before sending:' : 'Check before sending:'}</strong>
            <ul className="mt-1 space-y-0.5">{checks.map(c => <li key={c.text}>{c.level === 'error' ? 'x ' : '! '}{c.text}</li>)}</ul>
          </div>
        )}
      </div>}
      {guestRequest && (
        <div className="bg-amber-50 border-b border-amber-300 text-amber-900 px-6 py-3 text-sm print:hidden" role="status">
          <strong>The guest asked for changes:</strong> {guestRequest}
          <div className="text-xs mt-1">Edit the lines, press Save, then Send. Sending emails and alerts the guest with the updated total, and closes their request automatically.</div>
        </div>
      )}

      <main className="flex-1 max-w-5xl w-full mx-auto p-6 md:p-12 my-8 bg-white shadow-lg print:shadow-none print:my-0 print:p-0">
        
        {/* CLIENT BRIEF BOX */}
        {enquiryDetails && (() => { const brief = parseBrief(enquiryDetails.interests); const autoEnd = endDateFor(travelDate, brief.nights); return (
          <div className="bg-[#FAF7F0] border-l-4 border-[#C9A961] p-6 mb-8 print:border-none print:p-0">
            <h3 className="font-serif text-xl text-[#4B2A48] mb-4 flex items-center gap-2">
              <FileText size={20} className="text-[#C9A961]"/> Client Brief
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm text-gray-700">
              <div>
                <span className="block text-xs uppercase text-gray-500 mb-1">Travel Start</span>
                <strong>{enquiryDetails.travel_start}</strong>
              </div>
              <div>
                <span className="block text-xs uppercase text-gray-500 mb-1">Party Size</span>
                <strong>{enquiryDetails.party_size} Persons</strong>
              </div>
              <div>
                <span className="block text-xs uppercase text-gray-500 mb-1">Nights</span>
                <strong>{brief.nights ? `${brief.nights} night${brief.nights === 1 ? '' : 's'}` : 'Not given'}</strong>
              </div>
            </div>
            {brief.rows.length > 0 ? (
              <dl className="mt-4 grid md:grid-cols-2 gap-x-8 gap-y-3 text-sm text-gray-700">
                {brief.rows.map(r => (
                  <div key={r.label}>
                    <dt className="text-xs uppercase text-gray-500">{r.label}</dt>
                    <dd className="font-medium">{r.value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-4 text-sm font-medium text-gray-700">{enquiryDetails.interests || 'None specified'}</p>
            )}

            <div className="mt-4 pt-4 border-t border-[#E5DFD3] flex flex-wrap items-center gap-3 text-sm print:hidden">
              <label htmlFor="trip-end" className="text-xs uppercase text-gray-500">Trip end date</label>
              <input id="trip-end" type="date" value={travelEnd} min={travelDate || undefined} onChange={(e) => setTravelEnd(e.target.value)} className="border border-[#E5DFD3] bg-white px-2 py-1 rounded-sm" />
              {autoEnd && travelEnd === autoEnd && <span className="text-xs px-2 py-0.5 bg-green-50 text-green-800 border border-green-200">Auto: {travelDate} + {brief.nights} nights</span>}
              {autoEnd && travelEnd !== autoEnd && <button type="button" onClick={() => setTravelEnd(autoEnd)} className="text-xs underline text-[#4B2A48]">Reset to {autoEnd} ({brief.nights} nights)</button>}
              <span className="text-xs text-gray-500">{travelEnd ? (endFromBrief ? 'Worked out from the guest\'s nights. Check it and save the quote to keep it.' : 'Used to mark the trip finished and close it.') : 'Optional. If left empty the trip is assumed to last 7 days.'}</span>
            </div>

            <div className="mt-4 pt-4 border-t border-[#E5DFD3]">
              <span className="block text-xs uppercase text-gray-500 mb-2">Hotel Requirements</span>
              {enquiryDetails.has_hotel === 'yes' ? (
                <p className="text-sm text-green-700 font-medium">
                  Booked: {enquiryDetails.hotel_details || 'Details not provided'}
                </p>
              ) : (
                <div className="flex flex-wrap gap-4 text-sm bg-orange-50 text-orange-700 p-3 rounded-sm border border-orange-200">
                  <span><strong>Needs Booking:</strong></span>
                  <span>Budget: {enquiryDetails.hotel_budget || 'Any'}</span>
                  <span>Location: {enquiryDetails.hotel_location || 'Any'}</span>
                  <span>Vibe: {enquiryDetails.hotel_vibe || 'Any'}</span>
                </div>
              )}
            </div>
          </div>
        ) })()}

        {chosen.length > 0 && (
          <div className="print:hidden mb-8 border border-[#E5DFD3] bg-white p-4">
            <div className="text-xs uppercase tracking-widest text-[#4B2A48] font-bold mb-3">Client&apos;s choices in this quote</div>
            <div className="flex flex-wrap gap-2">
              {chosen.map(c => inQuote(c.match) ? (
                <span key={c.label} className="text-xs px-3 py-1 bg-green-50 text-green-800 border border-green-200">In quote: {c.label}</span>
              ) : (
                <button key={c.label} type="button" onClick={() => setItems([...items, { id: Date.now(), desc: c.label, pax: 1, cost: 0, sell: 0 }])}
                  className="text-xs px-3 py-1 bg-orange-50 text-orange-800 border border-orange-300 hover:bg-orange-100">
                  Missing: {c.label} (click to add a line)
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-between items-start border-b border-[#E5DFD3] pb-8 mb-8">
          <div>
            <h1 className="font-serif text-4xl text-[#4B2A48] mb-2">Proforma Invoice</h1>
            <p className="text-sm text-gray-500">Ref: {savedRef || 'Draft'}</p>
            <p className="text-sm text-gray-500">Date: {today}</p>
          </div>
          <div className="text-right">
            <img src="/brand/horizontal-colour.svg" alt="Peace and Afrova" className="h-12 w-auto" />
            <div className="text-sm text-gray-500">Group Company Ltd</div>
            <div className="text-sm text-gray-500 mt-2">Curepipe Forest Side, Mauritius</div>
            <div className="text-sm text-gray-500 mt-2 font-medium">Currency: {quoteCurrency}</div>
            {quoteCurrency !== 'MUR' && (
              <div className="text-[10px] text-gray-400 mt-1">
                FX Rate: 1 {quoteCurrency} = {(1 / currentRate).toFixed(2)} MUR
              </div>
            )}
          </div>
        </div>

        <div className="print:hidden mb-8 bg-[#FAF7F0] p-4 border border-[#E5DFD3] flex items-center justify-between">
          <div className="flex items-center gap-4">
            <span className="text-sm font-medium text-[#4B2A48]">Quick Add (Catalog):</span>
            <select value={selectedServiceId} onChange={handleAddFromCatalog} className="border border-[#4B2A48]/30 bg-white p-2 text-sm focus:outline-none focus:border-[#C9A961] w-64">
              <option value="">Select a service...</option>
              {catalog.map(service => <option key={service.id} value={service.id}>{service.name} (Rs {service.sell_price})</option>)}
            </select>
          </div>
        </div>

        <table className="w-full text-left mb-8 border-collapse">
          <thead>
            <tr className="border-b-2 border-[#4B2A48] text-xs tracking-widest uppercase text-[#4B2A48]">
              <th className="py-2 font-medium">Service Description</th><th className="py-2 font-medium text-center w-20">Qty</th><th className="py-2 font-medium text-right w-32 print:hidden">Net Cost</th><th className="py-2 font-medium text-right w-32">Sell (ex VAT)</th><th className="py-2 font-medium text-right w-32">Total</th><th className="print:hidden w-10"></th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-b border-[#E5DFD3] group">
                <td className="py-4 pr-4"><input type="text" value={item.desc} onChange={(e) => updateItem(item.id, 'desc', e.target.value)} placeholder="Enter service" className="w-full bg-transparent border-none focus:ring-0 p-0 text-sm font-medium text-[#1A1A1A] print:appearance-none" /></td>
                <td className="py-4 text-center"><input type="number" value={item.pax} onChange={(e) => updateItem(item.id, 'pax', parseInt(e.target.value))} className="w-16 text-center bg-transparent border-none focus:ring-0 p-0 text-sm print:appearance-none" /></td>
                <td className="py-4 text-right print:hidden"><input type="number" value={item.cost} onChange={(e) => updateItem(item.id, 'cost', parseFloat(e.target.value))} className="w-24 text-right bg-transparent border-none focus:ring-0 p-0 text-sm text-gray-400" /></td>
                <td className="py-4 text-right"><input type="number" value={item.sell} onChange={(e) => updateItem(item.id, 'sell', parseFloat(e.target.value))} className="w-24 text-right bg-transparent border-none focus:ring-0 p-0 text-sm font-medium text-[#4B2A48] print:appearance-none" /></td>
                <td className="py-4 text-right font-medium text-sm">{formatPrice(item.sell * item.pax)}</td>
                <td className="print:hidden text-center"><button onClick={() => removeItem(item.id)} className="text-red-400 opacity-0 group-hover:opacity-100 transition p-2"><Trash2 size={16} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>

        <button onClick={addItem} className="print:hidden flex items-center gap-2 text-sm text-[#A3502F] hover:text-[#4B2A48] transition mb-12"><Plus size={16} /> Add Custom Line</button>

        {totalMUR > 40000 && (
          <div className="bg-[#FAF7F0] border-l-4 border-[#C9A961] p-4 mb-6 flex items-center gap-3 print:hidden">
            <Gift className="text-[#C9A961]" size={24} />
            <div>
              <p className="font-medium text-[#4B2A48]">VIP Gift Eligible</p>
              <p className="text-sm text-gray-600">This order is over Rs 40,000. Remember to offer the complimentary premium notebook.</p>
            </div>
          </div>
        )}

        <div className="flex justify-end mb-16">
          <div className="w-80 space-y-3">
            <div className="flex justify-between text-sm text-gray-600"><span>Subtotal</span><span>{formatPrice(rawSubtotal)}</span></div>
            <div className="flex justify-between items-center text-sm text-[#C9A961] border-b border-[#E5DFD3] pb-3 print:border-none">
              <span className="flex items-center gap-1"><Percent size={14}/> Discount</span>
              <div className="flex items-center gap-2">
                <input type="number" min="0" max="100" value={discountPercent || ''} onChange={(e) => setDiscountPercent(parseFloat(e.target.value) || 0)} className="w-16 text-right bg-transparent border border-[#C9A961] rounded px-2 py-1 text-sm text-[#C9A961] focus:outline-none print:hidden" placeholder="0" />
                <span className="print:hidden">%</span><span className="hidden print:inline">({discountPercent}%)</span>
              </div>
            </div>
            {discountPercent > 0 && <div className="flex justify-between text-sm text-green-700"><span>Discount Amount</span><span>- {formatPrice(discountAmount)}</span></div>}
            <div className="flex justify-between text-sm text-gray-600"><span>VAT (15% on discounted total)</span><span>{formatPrice(vat)}</span></div>
            <div className="flex justify-between text-xl font-serif text-[#4B2A48] border-t-2 border-[#4B2A48] pt-3"><span>Total</span><span>{formatPrice(totalMUR)}</span></div>
          </div>
        </div>

        <div className="bg-[#FAF7F0] p-6 border border-[#E5DFD3] mb-8 print:bg-transparent print:border-none print:p-0">
          <h3 className="font-serif text-lg text-[#4B2A48] mb-4">Payment Details</h3>
          <div className="grid grid-cols-2 gap-6 text-sm text-gray-700">
            <div>
              <p className="font-medium text-[#4B2A48] mb-1">Bank Transfer</p>
              <p>Bank: Mauritius Commercial Bank (MCB)</p>
              <p>Account Name: Peace and Afrova Group Company Ltd</p>
              <p>Account No: 000456908943</p>
              <p>SWIFT / BIC: MCBLMUMU</p>
              <p>Account Currency: USD</p>
            </div>
            
            <div className="border-t border-[#E5DFD3] mt-4 pt-4 md:border-none md:mt-0 md:pt-0">
              <p className="font-medium text-[#4B2A48] mb-2 flex items-center gap-2">
                {policyType === 'aviation' ? <ShieldAlert size={16} className="text-orange-600"/> : null}
                {policyType === 'standard' ? 'Standard Payment Terms' : 'Aviation & Premium Terms'}
              </p>

              {policyType === 'standard' ? (
                <div className="space-y-1">
                  <p>• <strong>At Booking:</strong> 40% deposit required to confirm.</p>
                  <p>• <strong>30 Days Prior:</strong> 40% second instalment.</p>
                  <p>• <strong>14 Days Prior:</strong> 20% final balance.</p>
                  <p>• <em>(If booked within 30 days of arrival, 100% payment is required at confirmation).</em></p>
                </div>
              ) : (
                <div className="space-y-1">
                  <p>• <strong>At Booking:</strong> 30% deposit required to confirm.</p>
                  <p>• <strong>7 Days Prior:</strong> 70% final balance.</p>
                  <p>• <strong>Weather Policy:</strong> 100% refund or free reschedule if cancelled by the pilot/operator.</p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="bg-white p-6 border border-[#E5DFD3] print:border-none print:p-0">
          <h3 className="font-serif text-lg text-[#4B2A48] mb-2 flex items-center gap-2">
            <ShieldAlert size={18} className="text-[#C9A961]" /> Cancellation & Refund Policy
          </h3>
          <p className="text-xs text-gray-500 mb-4">All cancellations must be submitted in writing. The cancellation date is the date we receive the written request.</p>
          
          {policyType === 'standard' ? (
            <table className="w-full text-sm text-left border-collapse">
              <tbody>
                <tr className="border-b border-[#E5DFD3]"><td className="py-2">More than 60 days before arrival</td><td className="py-2 text-right">10% charge</td></tr>
                <tr className="border-b border-[#E5DFD3]"><td className="py-2">45 – 60 days before arrival</td><td className="py-2 text-right">25% charge</td></tr>
                <tr className="border-b border-[#E5DFD3]"><td className="py-2">30 – 44 days before arrival</td><td className="py-2 text-right">50% charge</td></tr>
                <tr className="border-b border-[#E5DFD3]"><td className="py-2">15 – 29 days before arrival</td><td className="py-2 text-right">75% charge</td></tr>
                <tr className="border-b border-[#E5DFD3]"><td className="py-2">0 – 14 days before arrival</td><td className="py-2 text-right font-medium">100% charge</td></tr>
                <tr><td className="py-2">No-show</td><td className="py-2 text-right font-medium">100% charge</td></tr>
              </tbody>
            </table>
          ) : (
            <ul className="text-sm text-gray-700 space-y-2 list-disc pl-5">
              <li><strong>Weather:</strong> If the pilot/operator cancels due to weather, you receive a 100% refund or free reschedule.</li>
              <li><strong>Client Cancellation:</strong> Subject to the specific terms of the helicopter/yacht operator. Due to the premium nature of this booking, deposits are generally non-refundable once the slot is confirmed.</li>
              <li><strong>Transfers:</strong> Private chauffeur services are non-refundable within 24 hours of dispatch.</li>
            </ul>
          )}
          
          <div className="mt-6 pt-4 border-t border-[#E5DFD3] text-xs text-gray-500">
            <p>Quote valid for 14 days. Refunds are processed via the original payment method. Bank fees and currency conversion costs may apply. This is a Proforma Invoice, not a final tax receipt.</p>
          </div>
        </div>

      </main>
    </div>
  )
}

export default function ClientBuilder() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-[#4B2A48]">Loading...</div>}>
      <BuilderContent />
    </Suspense>
  )
}
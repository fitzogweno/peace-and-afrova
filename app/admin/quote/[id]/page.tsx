"use client"

import { useState, useEffect } from 'react'
import { POLICY } from '../../../../lib/policy'
import Link from 'next/link'
import { ArrowLeft, Plus, Trash2, Printer, Save, Percent, Send } from 'lucide-react'
import { useParams } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import { adminFetch } from '../../../../lib/admin-fetch'

export default function QuotationBuilder() {
  const params = useParams()
  const enquiryId = params.id as string

  const [customerName, setCustomerName] = useState('Loading...')
  const [customerEmail, setCustomerEmail] = useState('')
  const [travelDate, setTravelDate] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [savedRef, setSavedRef] = useState('')
  const [today, setToday] = useState('')
  useEffect(() => { setToday(new Date().toLocaleDateString()) }, [])
  
  const [catalog, setCatalog] = useState<any[]>([])
  const [selectedServiceId, setSelectedServiceId] = useState('')
  const [discountPercent, setDiscountPercent] = useState<number>(0)

  const [items, setItems] = useState([
    { id: 1, desc: '', pax: 1, cost: 0, sell: 0 }
  ])

  useEffect(() => {
    async function fetchData() {
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
      )
      
      const { data: clientData } = await supabase
        .from('enquiries')
        .select(`travel_start, customers (full_name, email)`)
        .eq('id', enquiryId)
        .single()

      if (clientData && clientData.customers) {
        setCustomerName((clientData as unknown as { customers: { full_name: string; email: string } }).customers.full_name)
        setCustomerEmail((clientData as unknown as { customers: { full_name: string; email: string } }).customers.email)
        setTravelDate(clientData.travel_start)
      }

      const { data: serviceData } = await supabase
        .from('services')
        .select('*')
        .order('category', { ascending: true })
      
      if (serviceData) setCatalog(serviceData)
    }
    fetchData()
  }, [enquiryId])

  const handleAddFromCatalog = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const serviceId = e.target.value
    if (!serviceId) return

    const service = catalog.find(s => s.id === serviceId)
    if (service) {
      setItems([
        ...items,
        { 
          id: Date.now(), 
          desc: `${service.name}`, 
          pax: 1, 
          cost: service.net_cost, 
          sell: service.sell_price 
        }
      ])
    }
    setSelectedServiceId('')
  }

  const addItem = () => {
    setItems([...items, { id: Date.now(), desc: '', pax: 1, cost: 0, sell: 0 }])
  }

  const removeItem = (id: number) => {
    setItems(items.filter(item => item.id !== id))
  }

  const updateItem = (id: number, field: string, value: any) => {
    setItems(items.map(item => item.id === id ? { ...item, [field]: value } : item))
  }

  const rawSubtotal = items.reduce((acc, item) => acc + (item.sell * item.pax), 0)
  const discountAmount = rawSubtotal * (discountPercent / 100)
  const discountedSubtotal = rawSubtotal - discountAmount
  const vat = discountedSubtotal * 0.15
  const total = discountedSubtotal + vat

  async function handleSave() {
    setIsSaving(true)
    const res = await adminFetch('/api/quote', {
      method: 'POST',
      body: JSON.stringify({
        enquiry_id: enquiryId,
        travel_start: travelDate,
        subtotal: discountedSubtotal,
        vat,
        total,
        items
      })
    })

    if (res.ok) {
      const data = await res.json()
      setSavedRef(data.ref)
      alert(`Proforma Invoice saved! Reference: ${data.ref}`)
    } else {
      alert('Failed to save quote.')
    }
    setIsSaving(false)
  }

  async function handleSendEmail() {
    if (!savedRef) {
      alert("Please save the Proforma Invoice first before sending.")
      return
    }

    setIsSending(true)
    const res = await adminFetch('/api/send-quote', {
      method: 'POST',
      body: JSON.stringify({
        quoteRef: savedRef,
        clientEmail: customerEmail,
        clientName: customerName
      })
    })

    if (res.ok) {
      alert(`Proforma Invoice successfully sent to ${customerEmail}!`)
    } else {
      alert('Failed to send email. Make sure your Resend API key is correct.')
    }
    setIsSending(false)
  }

  return (
    <div className="min-h-screen bg-[#F5F0E6] flex flex-col font-sans text-[#1A1A1A]">
      
      <nav className="bg-[#4B2A48] text-white px-6 py-4 flex items-center justify-between print:hidden">
        <div className="flex items-center gap-6">
          <Link href="/admin" className="hover:text-[#C9A961] transition">
            <ArrowLeft size={20} />
          </Link>
          <div>
            <div className="text-xs tracking-[0.2em] uppercase text-[#C9A961]">Proforma Invoice Builder</div>
            <div className="font-serif text-lg">Client: {customerName}</div>
          </div>
        </div>
        
        <div className="flex items-center gap-4">
          <button onClick={handleSave} disabled={isSaving} className="flex items-center gap-2 bg-[#C9A961] text-[#4B2A48] px-6 py-2 text-sm font-medium hover:bg-white transition disabled:opacity-50">
            <Save size={16} /> {isSaving ? 'Saving...' : 'Save'}
          </button>
          
          <button onClick={handleSendEmail} disabled={isSending || !savedRef} className="flex items-center gap-2 bg-[#A3502F] text-white px-6 py-2 text-sm font-medium hover:bg-[#8A4125] transition disabled:opacity-50">
            <Send size={16} /> {isSending ? 'Sending...' : 'Send to Client'}
          </button>

          <button onClick={() => window.print()} className="flex items-center gap-2 border border-white/30 text-white px-6 py-2 text-sm font-medium hover:bg-white/10 transition">
            <Printer size={16} /> Print
          </button>
        </div>
      </nav>

      <main className="flex-1 max-w-5xl w-full mx-auto p-6 md:p-12 my-8 bg-white shadow-lg print:shadow-none print:my-0 print:p-0">
        
        <div className="flex justify-between items-start border-b border-[#E5DFD3] pb-8 mb-8">
          <div>
            <h1 className="font-serif text-4xl text-[#4B2A48] mb-2">Proforma Invoice</h1>
            <p className="text-sm text-gray-500">Ref: {savedRef || 'Draft'}</p>
            <p className="text-sm text-gray-500">Date: {today}</p>
          </div>
          <div className="text-right">
            <img src="/brand/horizontal-colour.svg" alt="Peace and Afrova" className="h-12 w-auto" />
            
            <div className="text-sm text-gray-500 mt-2">Curepipe Forest Side, Mauritius</div>
            <div className="text-sm text-gray-500">VAT: MU12345678</div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-8 mb-8">
          <div>
            <div className="text-xs tracking-widest uppercase text-[#A3502F] mb-2 font-medium">Prepared For</div>
            <div className="font-medium text-[#4B2A48]">{customerName}</div>
            <div className="text-sm text-gray-600">{customerEmail}</div>
            <div className="text-sm text-gray-600">Travel Date: {travelDate}</div>
          </div>
        </div>

        <div className="print:hidden mb-8 bg-[#FAF7F0] p-4 border border-[#E5DFD3] flex items-center justify-between">
          <div className="flex items-center gap-4">
            <span className="text-sm font-medium text-[#4B2A48]">Quick Add (ATS Catalog):</span>
            <select 
              value={selectedServiceId} 
              onChange={handleAddFromCatalog}
              className="border border-[#4B2A48]/30 bg-white p-2 text-sm focus:outline-none focus:border-[#C9A961] w-64"
            >
              <option value="">Select a service...</option>
              {catalog.map(service => (
                <option key={service.id} value={service.id}>
                  {service.name} (Rs {service.sell_price})
                </option>
              ))}
            </select>
          </div>
        </div>

        <table className="w-full text-left mb-8 border-collapse">
          <thead>
            <tr className="border-b-2 border-[#4B2A48] text-xs tracking-widest uppercase text-[#4B2A48]">
              <th className="py-2 font-medium">Service Description</th>
              <th className="py-2 font-medium text-center w-20">Pax</th>
              <th className="py-2 font-medium text-right w-32 print:hidden">Net Cost</th>
              <th className="py-2 font-medium text-right w-32">Sell Price</th>
              <th className="py-2 font-medium text-right w-32">Total</th>
              <th className="print:hidden w-10"></th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-b border-[#E5DFD3] group">
                <td className="py-4 pr-4">
                  <input 
                    type="text" 
                    value={item.desc}
                    onChange={(e) => updateItem(item.id, 'desc', e.target.value)}
                    placeholder="Enter service"
                    className="w-full bg-transparent border-none focus:ring-0 p-0 text-sm font-medium text-[#1A1A1A] print:appearance-none"
                  />
                </td>
                <td className="py-4 text-center">
                  <input 
                    type="number" 
                    value={item.pax}
                    onChange={(e) => updateItem(item.id, 'pax', parseInt(e.target.value))}
                    className="w-16 text-center bg-transparent border-none focus:ring-0 p-0 text-sm print:appearance-none"
                  />
                </td>
                <td className="py-4 text-right print:hidden">
                  <input 
                    type="number" 
                    value={item.cost}
                    onChange={(e) => updateItem(item.id, 'cost', parseFloat(e.target.value))}
                    className="w-24 text-right bg-transparent border-none focus:ring-0 p-0 text-sm text-gray-400"
                  />
                </td>
                <td className="py-4 text-right">
                  <input 
                    type="number" 
                    value={item.sell}
                    onChange={(e) => updateItem(item.id, 'sell', parseFloat(e.target.value))}
                    className="w-24 text-right bg-transparent border-none focus:ring-0 p-0 text-sm font-medium text-[#4B2A48] print:appearance-none"
                  />
                </td>
                <td className="py-4 text-right font-medium text-sm">
                  Rs {(item.sell * item.pax).toLocaleString()}
                </td>
                <td className="print:hidden text-center">
                  <button onClick={() => removeItem(item.id)} className="text-red-400 opacity-0 group-hover:opacity-100 transition p-2">
                    <Trash2 size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <button onClick={addItem} className="print:hidden flex items-center gap-2 text-sm text-[#A3502F] hover:text-[#4B2A48] transition mb-12">
          <Plus size={16} /> Add Custom Line
        </button>

        <div className="flex justify-end mb-16">
          <div className="w-80 space-y-3">
            <div className="flex justify-between text-sm text-gray-600">
              <span>Subtotal</span>
              <span>Rs {rawSubtotal.toLocaleString()}</span>
            </div>
            
            <div className="flex justify-between items-center text-sm text-[#C9A961] border-b border-[#E5DFD3] pb-3 print:border-none">
              <span className="flex items-center gap-1"><Percent size={14}/> Discount</span>
              <div className="flex items-center gap-2">
                <input 
                  type="number" 
                  min="0" 
                  max="100"
                  value={discountPercent || ''}
                  onChange={(e) => setDiscountPercent(parseFloat(e.target.value) || 0)}
                  className="w-16 text-right bg-transparent border border-[#C9A961] rounded px-2 py-1 text-sm text-[#C9A961] focus:outline-none print:hidden"
                  placeholder="0"
                />
                <span className="print:hidden">%</span>
                <span className="hidden print:inline">({discountPercent}%)</span>
              </div>
            </div>
            {discountPercent > 0 && (
              <div className="flex justify-between text-sm text-green-700">
                <span>Discount Amount</span>
                <span>- Rs {discountAmount.toLocaleString()}</span>
              </div>
            )}

            <div className="flex justify-between text-sm text-gray-600">
              <span>VAT (15% on discounted total)</span>
              <span>Rs {vat.toLocaleString()}</span>
            </div>
            
            <div className="flex justify-between text-xl font-serif text-[#4B2A48] border-t-2 border-[#4B2A48] pt-3">
              <span>Total</span>
              <span>Rs {total.toLocaleString()}</span>
            </div>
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
            <div>
              <p className="font-medium text-[#4B2A48] mb-1">Terms</p>
              <p>• {Math.round(POLICY.depositRate * 100)}% deposit required to confirm.</p>
              <p>• Balance due {POLICY.balanceDueDays} days before travel (a week after the deposit if you book closer).</p>
              <p>• Quote valid for 14 days.</p>
              <p className="mt-4 font-medium text-[#A3502F]">
                * This is a Proforma Invoice.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-[#E5DFD3] text-xs text-gray-500 leading-relaxed text-center">
          <p className="font-medium text-[#4B2A48] mb-2">Cancellation Policy</p>
          <p>Cancellation charges, as a share of the trip total: {POLICY.tiers.map((t) => `${t.label.toLowerCase()} ${Math.round(t.rate * 100)}%`).join('; ')}. Anything paid above the charge is returned or held as travel credit. Terms version {POLICY.version}.</p>
        </div>

      </main>
    </div>
  )
}
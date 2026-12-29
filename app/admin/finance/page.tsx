"use client"

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '../../utils/supabase'
import { Wallet, TrendingUp, AlertCircle, PieChart as PieIcon, BarChart3 } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { adminFetch } from '../../../lib/admin-fetch'

export default function FinanceDashboard() {
  const router = useRouter()
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function initFinance() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.push('/admin/login'); return }

      try {
        const res = await adminFetch('/api/finance')
        const json = await res.json()
        if (res.ok) setData(json)
      } catch (err) {
        console.error("Failed to load finance data", err)
      } finally {
        setLoading(false)
      }
    }
    initFinance()
  }, [router])

  if (loading) return <div className="text-[#4B2A48] font-serif text-2xl">Loading cockpit...</div>

  const cashCollected = data?.cashCollected || 0
  const balancesDue = data?.balancesDue || 0
  const totalGrossProfit = data?.totalGrossProfit || 0
  const chartData = data?.chartData || []

  const pieData = [
    { name: 'Cash Collected', value: cashCollected },
    { name: 'Balances Due', value: balancesDue },
  ]
  const COLORS = ['#4B2A48', '#C9A961']

  return (
    <div className="max-w-7xl mx-auto">
      <h1 className="font-serif text-4xl text-[#4B2A48] mb-8">Financial Cockpit</h1>
      
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
        <div className="bg-white p-8 shadow-sm border border-[#E5DFD3] flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-4"><Wallet className="text-[#4B2A48]" size={24} /><h2 className="text-sm tracking-widest uppercase text-gray-500 font-medium">Cash Collected</h2></div>
            <p className="text-3xl font-serif text-[#4B2A48]">Rs {cashCollected.toLocaleString()}</p>
          </div>
        </div>
        <div className="bg-white p-8 shadow-sm border border-[#E5DFD3] flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-4"><AlertCircle className="text-[#C9A961]" size={24} /><h2 className="text-sm tracking-widest uppercase text-gray-500 font-medium">Balances Due</h2></div>
            <p className="text-3xl font-serif text-[#C9A961]">Rs {balancesDue.toLocaleString()}</p>
          </div>
        </div>
        <div className="bg-[#4B2A48] p-8 shadow-sm flex flex-col justify-between text-white">
          <div>
            <div className="flex items-center gap-3 mb-4"><TrendingUp className="text-[#C9A961]" size={24} /><h2 className="text-sm tracking-widest uppercase text-white/70 font-medium">Total Est. Profit</h2></div>
            <p className="text-3xl font-serif text-white">Rs {totalGrossProfit.toLocaleString()}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-white p-8 shadow-sm border border-[#E5DFD3]">
          <div className="flex items-center gap-2 mb-6 text-[#4B2A48]"><BarChart3 size={20} /><h2 className="font-serif text-xl">Monthly Revenue vs Profit</h2></div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5DFD3" />
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#4A4A4A', fontSize: 12 }} />
                <YAxis width={64} axisLine={false} tickLine={false} tick={{ fill: '#4A4A4A', fontSize: 12 }} tickFormatter={(value: number) => `Rs ${Math.round(value / 1000)}k`} />
                <Tooltip cursor={{ fill: '#F5F0E6' }} contentStyle={{ borderRadius: '0', border: '1px solid #E5DFD3' }} />
                <Bar dataKey="revenue" name="Revenue" fill="#140F14" radius={[4, 4, 0, 0]} />
                <Bar dataKey="profit" name="Profit" fill="#C9A961" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-8 shadow-sm border border-[#E5DFD3]">
          <div className="flex items-center gap-2 mb-6 text-[#4B2A48]"><PieIcon size={20} /><h2 className="font-serif text-xl">Cash Flow Breakdown</h2></div>
          <div className="h-72 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={pieData} cx="50%" cy="50%" innerRadius={60} outerRadius={100} paddingAngle={5} dataKey="value">
                  {pieData.map((entry, index) => (<Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />))}
                </Pie>
                <Tooltip formatter={(value: any) => `Rs ${Number(value).toLocaleString()}`} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex justify-center gap-6 mt-4">
            <div className="flex items-center gap-2 text-sm text-gray-600"><div className="w-3 h-3 bg-[#4B2A48] rounded-full"></div> Collected</div>
            <div className="flex items-center gap-2 text-sm text-gray-600"><div className="w-3 h-3 bg-[#C9A961] rounded-full"></div> Outstanding</div>
          </div>
        </div>
      </div>
    </div>
  )
}
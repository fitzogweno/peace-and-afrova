export default function Loading() {
  return (
    <div className="min-h-screen bg-[#F5F0E6] flex items-center justify-center" role="status" aria-live="polite">
      <div className="text-center">
        <div className="w-10 h-10 border-2 border-[#C9A961]/30 border-t-[#C9A961] rounded-full animate-spin mx-auto mb-4" />
        <div className="text-[10px] tracking-[0.3em] uppercase text-[#1B4D3E] font-bold">Peace and Afrova</div>
      </div>
    </div>
  )
}

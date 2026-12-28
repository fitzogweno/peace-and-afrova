import { ShieldCheck } from 'lucide-react'

/**
 * The booking's security code (see lib/guest-code.ts). Shown on the guest's own pages so they can compare it with the code in
 * our emails and phone alerts. Renders nothing when there is no code.
 */
export default function GuestCodeCard({ code }: { code?: string | null }) {
  if (!code) return null
  return (
    <section className="bg-[#FAF7F0] border-l-4 border-[#1B4D3E] p-4 mb-8 print:hidden" aria-label="Your security code">
      <div className="text-xs tracking-widest uppercase text-[#1B4D3E] mb-1 font-medium flex items-center gap-2">
        <ShieldCheck size={14} /> Your security code
      </div>
      <div className="font-mono text-2xl tracking-[0.25em] font-bold text-[#1B4D3E]">{code}</div>
      <p className="text-xs text-[#4A4A4A] mt-2 leading-relaxed">
        Every genuine email and phone alert about this booking shows this code. If a message about your booking does not, do not pay or reply. Write to hello@peaceandafrova.com.
      </p>
    </section>
  )
}

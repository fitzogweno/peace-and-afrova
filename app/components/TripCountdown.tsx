import { Check } from 'lucide-react'
import { tripCountdown, type ScheduleChange } from '../../lib/trip-countdown'

/**
 * The guest's mission clock: days to arrival, the booking steps done so far, what comes next, and an honest line if the
 * pickup moved because the flight moved. Shown on the itinerary and the hub. Renders nothing without an arrival date.
 */
export default function TripCountdown({ travelStart, paymentStatus, intakeSubmitted, balanceDueDate, change }: {
  travelStart?: string | null
  paymentStatus?: string | null
  intakeSubmitted?: boolean | null
  balanceDueDate?: string | null
  change?: ScheduleChange | null
}) {
  const c = tripCountdown({ travelStart, paymentStatus, intakeSubmitted, balanceDueDate })
  if (!c) return null
  const current = c.steps.findIndex((s) => !s.done)
  return (
    <section className="bg-[#4B2A48] text-white p-5 md:p-6 mb-8 print:hidden" aria-label="Trip countdown">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <div>
          <div className="text-[10px] tracking-[0.25em] uppercase text-[#C9A961] mb-1">Mission clock</div>
          <div className="font-mono text-2xl md:text-3xl font-bold tabular-nums">{c.headline}</div>
        </div>
        <div className="text-xs text-white/70 pb-1">{c.arrivalLabel} · Mauritius</div>
      </div>

      <ol className="grid grid-cols-5 gap-1 mt-5" aria-label="Booking progress">
        {c.steps.map((s, i) => (
          <li key={s.key} className="flex flex-col items-center text-center">
            <div className="flex items-center w-full">
              <span className={`h-px flex-1 ${i === 0 ? 'bg-transparent' : s.done || i === current ? 'bg-[#C9A961]' : 'bg-white/25'}`} />
              <span
                className={`w-5 h-5 shrink-0 rounded-full flex items-center justify-center border ${
                  s.done ? 'bg-[#C9A961] border-[#C9A961] text-[#4B2A48]' : i === current ? 'border-[#C9A961] text-[#C9A961]' : 'border-white/30 text-transparent'
                }`}
                aria-label={`${s.label}: ${s.done ? 'done' : 'not yet'}`}
              >
                {s.done ? <Check size={12} strokeWidth={3} /> : i === current ? <span className="w-1.5 h-1.5 rounded-full bg-[#C9A961]" /> : null}
              </span>
              <span className={`h-px flex-1 ${i === c.steps.length - 1 ? 'bg-transparent' : s.done ? 'bg-[#C9A961]' : 'bg-white/25'}`} />
            </div>
            <span className={`mt-2 text-[10px] md:text-[11px] leading-tight ${s.done ? 'text-white' : 'text-white/60'}`}>{s.label}</span>
          </li>
        ))}
      </ol>

      {change && (
        <p className="mt-5 text-sm bg-[#C9A961] text-[#4B2A48] px-3 py-2 font-medium" role="status">
          Flight change: your pickup moved from {change.from} to {change.to}. We have already adjusted your chauffeur.
        </p>
      )}
      {c.next && <p className="mt-4 text-sm text-white/90">Next: {c.next}</p>}
    </section>
  )
}

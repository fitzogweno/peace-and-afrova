import { mauritiusToday } from './service-guarantee'
import { balanceDueDate } from './policy'
import { DRIVER_UNLOCK_DAYS } from './driver-unlock'

/**
 * The guest's "mission clock": how many days to arrival, which steps of the booking are done, and what comes next.
 * Pure functions (no database, no browser), so the pages and the tests use the same rules.
 * Arrival dates are Mauritius dates, so "today" is the Mauritius date whatever timezone the guest is in.
 */
export type StepKey = 'accepted' | 'deposit' | 'preferences' | 'balance' | 'driver'
export type Step = { key: StepKey; label: string; done: boolean }
export type Countdown = {
  days: number
  phase: 'before' | 'today' | 'during'
  headline: string
  arrivalLabel: string
  steps: Step[]
  next: string | null
}
export type ScheduleChange = { from: string; to: string; minutes: number }

const DAY = 86_400_000
const DURING_DAYS = 14 // there is no end date on a booking, so the tile is shown for two weeks after arrival, then hidden

const dateMs = (iso: string) => Date.parse(iso.slice(0, 10) + 'T00:00:00Z')
const fmt = (ms: number, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts }).format(ms)

export function tripCountdown(o: {
  travelStart?: string | null
  paymentStatus?: string | null
  intakeSubmitted?: boolean | null
  balanceDueDate?: string | null
  now?: Date
}): Countdown | null {
  if (!o.travelStart) return null
  const travel = dateMs(String(o.travelStart))
  if (Number.isNaN(travel)) return null
  const days = Math.round((travel - dateMs(mauritiusToday(o.now))) / DAY)
  if (days < -DURING_DAYS) return null

  const deposit = o.paymentStatus === 'Partially Paid' || o.paymentStatus === 'Paid'
  const balance = o.paymentStatus === 'Paid'
  const steps: Step[] = [
    { key: 'accepted', label: 'Accepted', done: true },
    { key: 'deposit', label: 'Deposit', done: deposit },
    { key: 'preferences', label: 'Preferences', done: !!o.intakeSubmitted },
    { key: 'balance', label: 'Balance', done: balance },
    { key: 'driver', label: 'Driver details', done: days <= DRIVER_UNLOCK_DAYS },
  ]

  let next: string | null = null
  if (days >= 0) {
    if (!deposit) next = 'Pay your deposit to confirm your trip.'
    else if (!o.intakeSubmitted) next = 'Share your trip preferences so we can prepare for you.'
    else if (!balance) {
      const dueMs = dateMs(o.balanceDueDate || balanceDueDate(String(o.travelStart), null))
      next = dateMs(mauritiusToday(o.now)) >= dueMs
        ? 'Your final balance is due now.'
        : `Your final balance is due on ${fmt(dueMs, { day: 'numeric', month: 'long' })}.`
    } else if (days > DRIVER_UNLOCK_DAYS) next = `Your driver's details unlock ${DRIVER_UNLOCK_DAYS} days before arrival.`
  }

  const phase = days > 0 ? 'before' : days === 0 ? 'today' : 'during'
  const headline = days > 1 ? `${days} days to arrival` : days === 1 ? 'Arrival tomorrow' : days === 0 ? 'Arrival day' : 'Your journey is under way'
  return { days, phase, headline, arrivalLabel: fmt(travel, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }), steps, next }
}

const hhmm = (v: unknown): string | null => {
  const m = /(\d{1,2}):(\d{2})/.exec(String(v ?? ''))
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null
}

/** The first pickup that was moved because the flight moved, for the plain "pickup moved from ... to ..." line. */
export function scheduleChange(jobs: unknown): ScheduleChange | null {
  if (!Array.isArray(jobs)) return null
  for (const j of jobs as Array<Record<string, unknown>>) {
    const minutes = Number(j?.delay_minutes) || 0
    const from = hhmm(j?.original_pickup_time)
    const to = hhmm(j?.pickup_time)
    if (minutes > 0 && from && to && from !== to) return { from, to, minutes }
  }
  return null
}

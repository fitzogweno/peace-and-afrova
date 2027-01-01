import { round2, DEPOSIT_RATE, BALANCE_DUE_DAYS } from './pricing'

/**
 * The commercial rules for payments and cancellations, in one place. The Terms page, proposal, reminders and admin tools
 * all read from here, so what a guest is told is always what the system enforces. Change a number here, nowhere else.
 * `version` is saved on every booking when the guest accepts, so we can always show which rules they agreed to.
 */
export const POLICY = {
  version: '2027-01',
  depositRate: DEPOSIT_RATE,
  balanceDueDays: BALANCE_DUE_DAYS,           // the balance is due this many days before arrival
  minDaysAfterDeposit: 7,       // booked late? the guest still gets a week after the deposit
  lastDaysBeforeArrival: 3,     // the balance is never due later than this (suppliers must be paid)
  graceDays: 3,                 // days after the due date before we ask the team to decide
  reminderDays: [21, 7, 1],     // friendly reminders, counted in days BEFORE the due date
  creditValidMonths: 12,
  tiers: [
    { minDays: 30, rate: 0.30, label: '30 days or more before arrival' },
    { minDays: 14, rate: 0.70, label: '14 to 29 days before arrival' },
    { minDays: 0, rate: 1.00, label: 'Less than 14 days before arrival, or no-show' },
  ],
} as const

const DAY = 86_400_000
const dayNum = (iso: string) => Math.floor(Date.parse(iso.slice(0, 10) + 'T00:00:00Z') / DAY)
const fromDayNum = (n: number) => new Date(n * DAY).toISOString().slice(0, 10)
/** The Mauritius calendar date (UTC+4, no daylight saving) as YYYY-MM-DD. */
export const todayMU = (now = new Date()) => new Date(now.getTime() + 4 * 3600_000).toISOString().slice(0, 10)
export const daysBetween = (fromIso: string, toIso: string) => dayNum(toIso) - dayNum(fromIso)
export const addDaysISO = (iso: string, n: number) => fromDayNum(dayNum(iso) + n)

/** The last day the guest can pay the balance without it counting as late. */
export function balanceDueDate(travelStart: string, depositPaidAt?: string | null, override?: string | null): string {
  if (override) return override.slice(0, 10)
  const paid = depositPaidAt ? todayMU(new Date(depositPaidAt)) : todayMU()
  const standard = dayNum(travelStart) - POLICY.balanceDueDays
  const earliest = dayNum(paid) + POLICY.minDaysAfterDeposit
  const latest = dayNum(travelStart) - POLICY.lastDaysBeforeArrival
  let due = Math.max(standard, earliest)
  due = Math.min(due, latest)
  due = Math.max(due, dayNum(paid)) // never earlier than the deposit itself
  return fromDayNum(due)
}

/** The latest date the team may agree to, so suppliers can always be paid before the trip. */
export const latestExtension = (travelStart: string) => addDaysISO(travelStart, -POLICY.lastDaysBeforeArrival)

export function tierFor(daysBefore: number) {
  return POLICY.tiers.find((t) => daysBefore >= t.minDays) || POLICY.tiers[POLICY.tiers.length - 1]
}

export type CancelQuote = { daysBefore: number; rate: number; tier: string; total: number; paid: number; charge: number; refund: number; owed: number }

/** What a cancellation costs under the policy. charge is a share of the trip total; refund is what we return; owed is what the guest still owes. */
export function cancellationQuote(o: { total: number; paid: number; travelStart: string; today?: string; chargeOverride?: number | null }): CancelQuote {
  const today = o.today || todayMU()
  const daysBefore = daysBetween(today, o.travelStart)
  const t = tierFor(daysBefore)
  const total = round2(o.total)
  const paid = round2(o.paid)
  const base = round2(total * t.rate)
  const charge = o.chargeOverride != null && Number.isFinite(o.chargeOverride) ? round2(Math.min(Math.max(o.chargeOverride, 0), total)) : base
  return { daysBefore, rate: t.rate, tier: t.label, total, paid, charge, refund: round2(Math.max(paid - charge, 0)), owed: round2(Math.max(charge - paid, 0)) }
}

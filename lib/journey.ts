// The trip lifecycle. The stage is always CALCULATED from facts already in the database, never typed in by hand,
// so it cannot be forgotten or wrong. Everything here is pure (no database) so it can be tested on its own.

export type Stage =
  | 'enquiry' | 'drafting' | 'proposal_sent' | 'tailoring' | 'awaiting_deposit'
  | 'planning' | 'ready' | 'travelling' | 'finished' | 'closed'

export const STAGES: { key: Stage; label: string }[] = [
  { key: 'enquiry', label: 'New enquiry' },
  { key: 'drafting', label: 'Quote in progress' },
  { key: 'proposal_sent', label: 'Proposal sent' },
  { key: 'tailoring', label: 'Guest asked for changes' },
  { key: 'awaiting_deposit', label: 'Awaiting deposit' },
  { key: 'planning', label: 'Planning' },
  { key: 'ready', label: 'Ready to travel' },
  { key: 'travelling', label: 'Travelling' },
  { key: 'finished', label: 'Trip finished' },
  { key: 'closed', label: 'Closed' },
]
export const stageLabel = (s: Stage) => STAGES.find((x) => x.key === s)?.label || s

import { balanceDueDate } from './policy'
export const ASSUMED_TRIP_DAYS = 7 // trip length used when the quote has no end date
export const AUTOMATION_FROM = process.env.JOURNEY_AUTOMATION_FROM || '2026-12-28' // automatic emails and closing only touch items from this date on

export type JourneyInput = {
  now?: Date
  closedAt?: string | null
  enquiry: { id: string; created_at: string; travel_start?: string | null }
  quote?: { booking_ref: string; quote_status?: string | null; counter_offer_status?: string | null; sent_at?: string | null; created_at: string; travel_end?: string | null; travel_start?: string | null } | null
  booking?: { balance_due_date?: string | null; payment_status?: string | null; intake_submitted?: boolean | null; travel_start?: string | null; created_at: string } | null
  suppliers?: { driver_name?: string | null; status?: string | null }[]
  lastActivityAt?: string | null // newest logged event, falls back to the newest timestamp we know
  pendingNotice?: boolean
}

export type Flag = { key: string; label: string; level: 'warn' | 'alert' }
export type Journey = {
  stage: Stage; label: string
  nextAction: string
  daysToArrival: number | null; daysSinceActivity: number
  arrival: string | null; end: string | null; endAssumed: boolean
  flags: Flag[]
}

/** The Mauritius calendar date (UTC+4, no daylight saving) as YYYY-MM-DD. */
export const mauritiusDate = (d: Date) => new Date(d.getTime() + 4 * 3600_000).toISOString().slice(0, 10)
const dayNum = (iso: string) => Math.floor(new Date(iso.slice(0, 10) + 'T00:00:00Z').getTime() / 86_400_000)
export const addDays = (iso: string, n: number) => new Date((dayNum(iso) + n) * 86_400_000).toISOString().slice(0, 10)

export function journeyOf(i: JourneyInput): Journey {
  const now = i.now || new Date()
  const today = mauritiusDate(now)
  const arrival = i.booking?.travel_start || i.quote?.travel_start || i.enquiry.travel_start || null
  const endAssumed = !i.quote?.travel_end
  const end = i.quote?.travel_end || (arrival ? addDays(arrival, ASSUMED_TRIP_DAYS) : null)
  const q = i.quote, b = i.booking
  const lastAct = i.lastActivityAt || b?.created_at || q?.sent_at || q?.created_at || i.enquiry.created_at
  const daysSinceActivity = Math.max(0, dayNum(today) - dayNum(mauritiusDate(new Date(lastAct))))
  const daysToArrival = arrival ? dayNum(arrival) - dayNum(today) : null

  let stage: Stage
  let nextAction = ''
  if (i.closedAt) { stage = 'closed'; nextAction = 'Nothing. Reopen it if the guest comes back.' }
  else if (!q) { stage = 'enquiry'; nextAction = 'Build and send the proposal.' }
  else if (!b) {
    if (q.quote_status === 'Draft') { stage = 'drafting'; nextAction = 'Finish the quote and press Send.' }
    else if (q.counter_offer_status === 'Pending') { stage = 'tailoring'; nextAction = 'Edit the quote and press Send. The guest is told automatically.' }
    else { stage = 'proposal_sent'; nextAction = 'Waiting for the guest. Reminders go out automatically.' }
  } else {
    const paid = b.payment_status
    const started = arrival !== null && today >= arrival
    const over = end !== null && today > end
    if (paid === 'Pending') { stage = 'awaiting_deposit'; nextAction = i.pendingNotice ? 'Check the bank and confirm the guest\'s payment notice.' : 'Waiting for the deposit. The guest is reminded automatically.' }
    else if (over) { stage = 'finished'; nextAction = paid === 'Paid' ? 'Thank-you and review request go out automatically, then it closes itself.' : 'Trip is over but the balance is unpaid. Collect it, then it closes itself.' }
    else if (started) { stage = 'travelling'; nextAction = 'Guest is travelling. Watch the dispatch board.' }
    else if (paid === 'Paid') { stage = 'ready'; nextAction = 'Fully paid. Make sure suppliers and the driver are confirmed.' }
    else { stage = 'planning'; nextAction = 'Confirm suppliers, collect preferences and the balance (due 30 days before arrival, or a week after the deposit for late bookings).' }
  }

  const flags: Flag[] = []
  const add = (key: string, label: string, level: Flag['level'] = 'warn') => flags.push({ key, label, level })
  if (stage !== 'closed') {
    if ((stage === 'enquiry' || stage === 'drafting') && daysSinceActivity >= 1) add('no_quote', `Enquiry waiting ${daysSinceActivity} day${daysSinceActivity === 1 ? '' : 's'} for a proposal`, daysSinceActivity >= 2 ? 'alert' : 'warn')
    if (stage === 'tailoring' && daysSinceActivity >= 1) add('tailor_waiting', 'Guest is waiting for your reply', 'alert')
    if (stage === 'proposal_sent' && daysSinceActivity >= 7) add('stale_proposal', `No response for ${daysSinceActivity} days`)
    if (stage === 'awaiting_deposit' && daysSinceActivity >= 3) add('deposit_late', `Deposit outstanding ${daysSinceActivity} days`, daysSinceActivity >= 7 ? 'alert' : 'warn')
    if (i.pendingNotice) add('notice', 'Payment notice to check', 'alert')
    if (b && (stage === 'planning' || stage === 'ready') && daysToArrival !== null) {
      const dueOn = b.balance_due_date || (arrival ? balanceDueDate(arrival, b.created_at) : null)
      if (b.payment_status !== 'Paid' && dueOn && today >= dueOn) {
        const late = dayNum(today) - dayNum(dueOn)
        add('balance_due', late > 0 ? `Balance ${late} day${late === 1 ? '' : 's'} overdue` : 'Balance due today', late >= 3 || daysToArrival < 0 ? 'alert' : 'warn')
      }
      if (!b.intake_submitted && daysToArrival <= 14) add('no_intake', 'Guest has not sent arrival preferences')
      const driver = (i.suppliers || []).some((s) => s.driver_name)
      if (!driver && daysToArrival <= 5) add('no_driver', 'No driver assigned yet', 'alert')
    }
    if (stage === 'finished' && b?.payment_status !== 'Paid') add('unpaid_finished', 'Trip finished with money outstanding', 'alert')
    if (b && endAssumed && (stage === 'planning' || stage === 'ready' || stage === 'travelling')) add('end_assumed', `End date assumed (arrival + ${ASSUMED_TRIP_DAYS} days)`)
  }
  return { stage, label: stageLabel(stage), nextAction, daysToArrival, daysSinceActivity, arrival, end, endAssumed, flags }
}

// ---- reminder rules (pure) -------------------------------------------------------------------------------------------
export type ReminderKind = 'proposal_unopened' | 'proposal_decide' | 'proposal_final' | 'intake_1' | 'intake_2' | 'thank_you'
export type RuleInput = { j: Journey; sentAt?: string | null; viewed: boolean; done: Set<string>; booking?: { payment_status?: string | null; intake_submitted?: boolean | null } | null; now?: Date }

/** Which guest reminders are due right now. Each fires once (`done` holds the kinds already sent). */
export function dueReminders(r: RuleInput): ReminderKind[] {
  const out: ReminderKind[] = []
  const now = r.now || new Date()
  if (r.j.stage === 'proposal_sent' && r.sentAt) {
    const age = dayNum(mauritiusDate(now)) - dayNum(mauritiusDate(new Date(r.sentAt)))
    if (age >= 14) { if (!r.done.has('proposal_final')) out.push('proposal_final') }
    else if (age >= 7) { if (!r.done.has('proposal_decide')) out.push('proposal_decide') }
    else if (age >= 3 && !r.viewed) { if (!r.done.has('proposal_unopened')) out.push('proposal_unopened') }
  }
  if ((r.j.stage === 'planning' || r.j.stage === 'ready') && r.booking && !r.booking.intake_submitted && r.j.daysToArrival !== null) {
    if (r.j.daysToArrival <= 4 && r.j.daysToArrival >= 0) { if (!r.done.has('intake_2')) out.push('intake_2') }
    else if (r.j.daysToArrival <= 14 && r.j.daysToArrival > 4) { if (!r.done.has('intake_1')) out.push('intake_1') }
  }
  if (r.j.stage === 'finished' && r.booking?.payment_status === 'Paid' && !r.done.has('thank_you')) out.push('thank_you')
  return out
}

export const LAPSE_DAYS = 21
export const COMPLETE_CLOSE_DAYS = 14
/** Closing rules that need no human: a long-silent proposal lapses; a fully paid trip closes two weeks after it ends. */
export function autoCloseReason(j: Journey, sentAt: string | null | undefined, now = new Date()): 'lapsed' | 'completed' | null {
  const today = dayNum(mauritiusDate(now))
  if (j.stage === 'proposal_sent' && sentAt && today - dayNum(mauritiusDate(new Date(sentAt))) >= LAPSE_DAYS) return 'lapsed'
  if (j.stage === 'finished' && j.end && today - dayNum(j.end) >= COMPLETE_CLOSE_DAYS && !j.flags.some((f) => f.key === 'unpaid_finished')) return 'completed'
  return null
}

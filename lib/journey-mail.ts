import { sendGuestAck } from './guest-ack'
import { sendTripPush } from './push'
import { addDays, LAPSE_DAYS, mauritiusDate, type ReminderKind } from './journey'
import type { Trip } from './journey-log'

const FROM = 'Peace and Afrova <bookings@peaceandafrova.com>'
export type ManualKind = 'manual_proposal' | 'manual_deposit' | 'manual_intake' | 'manual_balance'

type Copy = { subject: string; heading: string; intro: string; button: string; path: 'quote' | 'hub' | 'review'; footer: string }

function copyFor(kind: ReminderKind | ManualKind, t: Trip): Copy {
  const lapse = t.sentAt ? addDays(mauritiusDate(new Date(t.sentAt)), LAPSE_DAYS) : ''
  switch (kind) {
    case 'proposal_unopened':
      return { subject: `Your travel proposal is ready - Ref: ${t.ref}`, heading: 'Your proposal is waiting for you',
        intro: 'We prepared your personalised travel proposal a few days ago and wanted to make sure it reached you. It opens straight from the button below, with every service and price listed.',
        button: 'Open your proposal', path: 'quote', footer: 'You can tailor it, ask for changes or accept it from the same page.' }
    case 'proposal_decide': case 'manual_proposal':
      return { subject: `Any questions about your proposal? - Ref: ${t.ref}`, heading: 'Can we help you decide?',
        intro: 'You have had a look at your proposal and we would love to help you finish it. If something is not quite right, the "tailor" button lets you tell us what to change, and we update it for you. If it already looks good, you can accept it in one tap.',
        button: 'Review your proposal', path: 'quote', footer: 'Prices and availability can change, so we suggest deciding soon.' }
    case 'proposal_final':
      return { subject: `Last reminder about your proposal - Ref: ${t.ref}`, heading: 'Your proposal closes soon',
        intro: `We will keep your proposal open until ${lapse}, after which we will close it so your dates are not held. If you would still like to travel, or want it adjusted, just open it and tell us.`,
        button: 'Open your proposal', path: 'quote', footer: 'If your plans changed, no action is needed. You are always welcome to ask for a new proposal.' }
    case 'manual_deposit':
      return { subject: `Your deposit secures your trip - Ref: ${t.bookingRef || t.ref}`, heading: 'One step left to secure your trip',
        intro: 'Your deposit is what confirms your services. The bank details and your payment reference are on your proposal page. If you have already paid, press "I have paid" there and we will confirm it.',
        button: 'See payment details', path: 'quote', footer: 'Tell us if anything is unclear. We are happy to help.' }
    case 'intake_1':
      return { subject: `Tell us about your arrival - Ref: ${t.bookingRef}`, heading: 'Help us prepare your arrival',
        intro: 'Your trip is coming up. A minute of your time on arrival preferences (flight number, dietary needs, special occasions, child seats) lets us have everything ready before you land.',
        button: 'Share your preferences', path: 'hub', footer: 'You can change them any time before you travel.' }
    case 'intake_2': case 'manual_intake':
      return { subject: `We still need your flight details - Ref: ${t.bookingRef}`, heading: 'Your arrival details, please',
        intro: 'You travel very soon and we do not yet have your arrival preferences, including your flight number, which your driver uses to track your landing. It takes about a minute.',
        button: 'Share your preferences', path: 'hub', footer: 'Reply to this email if easier and we will fill it in for you.' }
    case 'manual_balance':
      return { subject: `Your final balance - Ref: ${t.bookingRef}`, heading: 'Your final balance',
        intro: 'Your final balance is due before arrival so everything is confirmed for your trip. The bank details and your payment reference are on your dashboard. If you have already paid, press "I have paid" and we will confirm it.',
        button: 'See payment details', path: 'hub', footer: 'Choose "OUR" charges when sending, so the full amount arrives.' }
    case 'thank_you':
      return { subject: `Thank you for travelling with us - Ref: ${t.bookingRef}`, heading: 'Thank you for travelling with us',
        intro: 'We hope Mauritius gave you everything you hoped for. If you have a minute, a short review helps other travellers and means a great deal to our team.',
        button: 'Leave a review', path: 'review', footer: 'We would love to welcome you back.' }
  }
}

/** Sends one reminder in the same branded format as every other guest email (with the security code). Returns true if it went out. */
export async function sendJourneyReminder(kind: ReminderKind | ManualKind, t: Trip): Promise<boolean> {
  const ref = t.bookingRef || t.ref
  if (!ref || !t.customer.email) return false
  const c = copyFor(kind, t)
  const path = c.path === 'review' ? '/reviews/submit' : `/portal/${c.path === 'hub' ? 'hub' : 'quote'}?ref=${encodeURIComponent(ref)}`
  const ok = await sendGuestAck({
    to: t.customer.email, name: t.customer.name, bookingRef: ref, from: FROM,
    subject: c.subject, heading: c.heading, intro: c.intro, details: [],
    button: { label: c.button, path }, footer: c.footer,
  })
  if (ok && c.path !== 'review') await sendTripPush(ref, { title: c.heading, body: c.button + '.', url: path, tag: 'journey-reminder' })
  return ok
}

/** Which "remind now" email fits where the trip is. */
export function manualKindFor(t: Trip): ManualKind | null {
  switch (t.journey.stage) {
    case 'proposal_sent': case 'tailoring': return 'manual_proposal'
    case 'awaiting_deposit': return 'manual_deposit'
    case 'planning': case 'ready': return t.booking && !t.booking.intake_submitted ? 'manual_intake' : t.booking?.payment_status !== 'Paid' ? 'manual_balance' : null
    default: return null
  }
}

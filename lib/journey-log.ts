import { supabaseAdmin } from './supabase-admin'
import { journeyOf, AUTOMATION_FROM, type Journey } from './journey'

// Activity log + loader for the Trips page and the daily follow-up cron. Logging never throws: the guest's action has already
// succeeded by the time we note it, so a logging problem must not turn into an error for them.

export type EventKind =
  | 'enquiry_received' | 'proposal_sent' | 'proposal_viewed' | 'tailor_requested' | 'proposal_updated' | 'proposal_declined'
  | 'accepted' | 'payment_notice' | 'payment_confirmed' | 'payment_short' | 'payment_rejected' | 'intake_submitted'
  | 'payment_request' | 'payment_extended' | 'cancelled' | 'admin_reminder' | 'closed' | 'reopened' | 'snoozed' | 'unsnoozed' | 'note' | `reminder:${string}`

/** Kinds that are our own nudges or passive views: they must not make a silent guest look "active". */
export const PASSIVE_KINDS = (k: string) => k.startsWith('reminder:') || k === 'proposal_viewed' || k === 'admin_reminder'

export async function logJourney(o: { enquiryId?: string | null; ref?: string | null; kind: EventKind; detail?: string; actor?: string; dedupeHours?: number }): Promise<void> {
  try {
    const db = supabaseAdmin()
    let enquiryId = o.enquiryId || null
    if (!enquiryId && o.ref) {
      const { data } = await db.from('quotations').select('enquiry_id').eq('booking_ref', o.ref).maybeSingle()
      enquiryId = (data as any)?.enquiry_id || null
    }
    if (!enquiryId) return
    if (o.dedupeHours) {
      const since = new Date(Date.now() - o.dedupeHours * 3600_000).toISOString()
      const { data: recent } = await db.from('journey_events').select('id').eq('enquiry_id', enquiryId).eq('kind', o.kind).gte('created_at', since).limit(1)
      if (recent && recent.length) return
    }
    await db.from('journey_events').insert({ enquiry_id: enquiryId, booking_ref: o.ref || null, kind: o.kind, detail: o.detail ? o.detail.slice(0, 500) : null, actor: o.actor || 'system' })
  } catch (e) {
    console.error('JOURNEY LOG FAILED:', e)
  }
}

export type Trip = {
  enquiryId: string
  customer: { name: string; email: string; phone: string; country: string }
  destination: string; partySize: number | null
  ref: string | null; bookingRef: string | null
  currency: string; total: number
  sentAt: string | null; viewed: boolean; viewCount: number
  closedAt: string | null; closedReason: string | null; pausedUntil: string | null
  done: Set<string>
  quoteSaved: boolean
  booking: { payment_status?: string | null; intake_submitted?: boolean | null } | null
  journey: Journey
  automated: boolean // automatic emails/closing only apply from AUTOMATION_FROM on, so old test data is never touched
  paused: boolean
  createdAt: string
}

const chunk = <T,>(a: T[], n = 100) => { const out: T[][] = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out }
async function inQuery(db: any, table: string, col: string, ids: string[], select = '*') {
  const rows: any[] = []
  for (const part of chunk(ids)) {
    const { data } = await db.from(table).select(select).in(col, part)
    if (data) rows.push(...data)
  }
  return rows
}

/** Everything the Trips page and the cron need, in a handful of queries. Stage and flags are derived here, never stored. */
export async function loadTrips(opts: { enquiryId?: string; now?: Date } = {}): Promise<Trip[]> {
  const db = supabaseAdmin()
  const now = opts.now || new Date()
  let eq = db.from('enquiries').select('id, customer_id, travel_start, party_size, destination, created_at, closed_at, closed_reason, reminders_paused_until').order('created_at', { ascending: false }).limit(500)
  if (opts.enquiryId) eq = eq.eq('id', opts.enquiryId)
  const { data: enquiries } = await eq
  const enqs: any[] = enquiries || []
  if (!enqs.length) return []
  const ids = enqs.map((e) => e.id)

  const [customers, quotes, events] = await Promise.all([
    inQuery(db, 'customers', 'id', [...new Set(enqs.map((e) => e.customer_id).filter(Boolean))] as string[], 'id, full_name, email, phone, country'),
    inQuery(db, 'quotations', 'enquiry_id', ids, 'id, enquiry_id, booking_ref, quote_status, counter_offer_status, sent_at, created_at, travel_start, travel_end, total, currency'),
    inQuery(db, 'journey_events', 'enquiry_id', ids, 'enquiry_id, kind, created_at'),
  ])
  const qIds = quotes.map((q) => q.id)
  const refs = quotes.map((q) => q.booking_ref)
  const [bookings, suppliers, notices, payments] = await Promise.all([
    inQuery(db, 'bookings', 'quotation_id', qIds, 'id, booking_ref, quotation_id, travel_start, payment_status, intake_submitted, created_at, total_amount, currency, balance_due_date'),
    inQuery(db, 'supplier_bookings', 'quotation_id', qIds, 'quotation_id, driver_name, status'),
    inQuery(db, 'payment_notices', 'booking_ref', refs, 'booking_ref, status'),
    inQuery(db, 'payments', 'quotation_id', qIds, 'quotation_id, received_at'),
  ])

  const custById = new Map(customers.map((c) => [c.id, c]))
  const out: Trip[] = []
  for (const e of enqs) {
    const myQuotes = quotes.filter((q) => q.enquiry_id === e.id)
    const booked = myQuotes.find((q) => bookings.some((b) => b.quotation_id === q.id))
    const q = booked || [...myQuotes].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0] || null
    const b = q ? bookings.find((x) => x.quotation_id === q.id) || null : null
    const evs = events.filter((x) => x.enquiry_id === e.id)
    const sentAt: string | null = q?.sent_at || null
    const sinceSent = (k: string) => (x: any) => x.kind === k && (!sentAt || String(x.created_at) >= sentAt)
    const viewedEvs = evs.filter(sinceSent('proposal_viewed'))
    const done = new Set<string>(evs.filter((x) => x.kind.startsWith('reminder:') && (!sentAt || String(x.created_at) >= sentAt)).map((x) => x.kind.slice(9)))
    const pendingNotice = !!q && notices.some((n) => n.booking_ref === q.booking_ref && n.status === 'Pending')
    // "Activity" = something the guest or the team did. Our own reminders and passive page views do not count.
    const stamps: string[] = [e.created_at, q?.created_at, q?.sent_at, b?.created_at,
      ...payments.filter((p) => p.quotation_id === q?.id).map((p) => p.received_at),
      ...evs.filter((x) => !PASSIVE_KINDS(x.kind)).map((x) => x.created_at)].filter(Boolean)
    const lastActivityAt = stamps.sort().slice(-1)[0] || e.created_at
    const journey = journeyOf({
      now, closedAt: e.closed_at,
      enquiry: { id: e.id, created_at: e.created_at, travel_start: e.travel_start },
      quote: q ? { booking_ref: q.booking_ref, quote_status: q.quote_status, counter_offer_status: q.counter_offer_status, sent_at: q.sent_at, created_at: q.created_at, travel_end: q.travel_end, travel_start: q.travel_start } : null,
      booking: b ? { payment_status: b.payment_status, intake_submitted: b.intake_submitted, travel_start: b.travel_start, created_at: b.created_at } : null,
      suppliers: q ? suppliers.filter((s) => s.quotation_id === q.id) : [],
      lastActivityAt, pendingNotice,
    })
    const c = custById.get(e.customer_id) || {}
    out.push({
      enquiryId: e.id,
      customer: { name: c.full_name || 'Guest', email: c.email || '', phone: c.phone || '', country: c.country || '' },
      destination: e.destination || '', partySize: e.party_size ?? null,
      ref: q && !String(q.booking_ref).startsWith('DRAFT-') ? q.booking_ref : null,
      bookingRef: b ? b.booking_ref : null,
      currency: q?.currency || 'MUR', total: Number(q?.total || 0),
      sentAt, viewed: viewedEvs.length > 0, viewCount: viewedEvs.length,
      closedAt: e.closed_at || null, closedReason: e.closed_reason || null, pausedUntil: e.reminders_paused_until || null,
      done, quoteSaved: !!q, booking: b ? { payment_status: b.payment_status, intake_submitted: b.intake_submitted } : null,
      journey,
      automated: String(e.created_at).slice(0, 10) >= AUTOMATION_FROM || (!!sentAt && sentAt.slice(0, 10) >= AUTOMATION_FROM) || (!!b && String(b.created_at).slice(0, 10) >= AUTOMATION_FROM),
      paused: !!e.reminders_paused_until && new Date(e.reminders_paused_until) > now,
      createdAt: e.created_at,
    })
  }
  return out
}

export type TimelineItem = { at: string; kind: string; label: string; detail?: string; actor: string; source: 'log' | 'record' }

const LABELS: Record<string, string> = {
  enquiry_received: 'Enquiry received', proposal_sent: 'Proposal sent to guest', proposal_viewed: 'Guest opened the proposal',
  tailor_requested: 'Guest asked for changes', proposal_updated: 'Updated proposal sent', proposal_declined: 'Changes declined, guest told',
  accepted: 'Guest accepted the proposal', payment_notice: 'Guest reported a payment', payment_confirmed: 'Payment confirmed',
  payment_short: 'Payment received, slightly short', payment_rejected: 'Payment notice not matched', intake_submitted: 'Guest sent arrival preferences',
  admin_reminder: 'Reminder sent by you', closed: 'Closed', reopened: 'Reopened', snoozed: 'Reminders paused', unsnoozed: 'Reminders resumed', note: 'Note',
}
export const eventLabel = (kind: string) => kind.startsWith('reminder:') ? `Automatic reminder (${kind.slice(9).replace(/_/g, ' ')})` : (LABELS[kind] || kind)

/** The full dated history of one trip: the logged events plus the dates already stored in the database, so older trips have a story too. */
export async function loadTimeline(enquiryId: string): Promise<TimelineItem[]> {
  const db = supabaseAdmin()
  const { data: enq } = await db.from('enquiries').select('id, created_at').eq('id', enquiryId).maybeSingle()
  if (!enq) return []
  const { data: evs } = await db.from('journey_events').select('kind, detail, actor, created_at').eq('enquiry_id', enquiryId).order('created_at', { ascending: true })
  const items: TimelineItem[] = (evs || []).map((e: any) => ({ at: e.created_at, kind: e.kind, label: eventLabel(e.kind), detail: e.detail || undefined, actor: e.actor, source: 'log' as const }))
  const logged = new Set(items.map((i) => i.kind))
  const rec = (at: string | null | undefined, kind: string, detail?: string) => { if (at && !logged.has(kind)) items.push({ at, kind, label: eventLabel(kind), detail, actor: 'system', source: 'record' }) }
  rec((enq as any).created_at, 'enquiry_received')
  const { data: qs } = await db.from('quotations').select('id, sent_at').eq('enquiry_id', enquiryId)
  const quotes: any[] = qs || []
  for (const q of quotes) rec(q.sent_at, 'proposal_sent')
  if (quotes.length) {
    const { data: bs } = await db.from('bookings').select('id, created_at').in('quotation_id', quotes.map((q) => q.id))
    for (const b of (bs as any[]) || []) rec(b.created_at, 'accepted')
    const { data: ps } = await db.from('payments').select('payment_type, received_at').in('quotation_id', quotes.map((q) => q.id))
    for (const p of (ps as any[]) || []) if (p.received_at && !items.some((i) => i.kind === 'payment_confirmed' && i.detail?.startsWith(p.payment_type))) items.push({ at: p.received_at, kind: 'payment_confirmed', label: eventLabel('payment_confirmed'), detail: p.payment_type, actor: 'system', source: 'record' })
  }
  return items.sort((a, b) => String(a.at).localeCompare(String(b.at)))
}

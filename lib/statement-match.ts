import { supabaseAdmin } from './supabase-admin'
import { paymentState } from './payments'
import { payRef, type PayType } from './bank-details'
import { SHORT_TOLERANCE } from './payments'

export type StatementMatch = {
  line: number; text: string; bookingId: string; ref: string; reference: string; type: PayType; guest: string; currency: string
  expected: number; found: number | null; date: string | null; result: 'exact' | 'over' | 'short' | 'no-amount' | 'not-open'
}

const REF_RE = /PA-\d{4}-[A-Z0-9]{8}/gi
const MONTHS: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' }

function findDate(text: string): string | null {
  let m = text.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/)
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  m = text.match(/\b(\d{1,2})[-/ ]([A-Za-z]{3})[a-z]*[-/ ](20\d{2})\b/)
  if (m && MONTHS[m[2].toLowerCase()]) return `${m[3]}-${MONTHS[m[2].toLowerCase()]}-${m[1].padStart(2, '0')}`
  m = text.match(/\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2})\b/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` // day first, as banks in Mauritius print it
  return null
}

function numbersIn(text: string): number[] {
  const cleaned = text.replace(REF_RE, ' ').replace(/\b20\d{2}[-/]\d{1,2}[-/]\d{1,2}\b/g, ' ').replace(/\b\d{1,2}[-/ ][A-Za-z]{3,9}[-/ ]20\d{2}\b/g, ' ').replace(/\b\d{1,2}[-/]\d{1,2}[-/]20\d{2}\b/g, ' ')
  const out: number[] = []
  for (const m of cleaned.matchAll(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g)) {
    const n = Number(m[0].replace(/,/g, ''))
    if (Number.isFinite(n) && n > 0) out.push(n)
  }
  return out
}

/**
 * Reads bank statement lines (any CSV or pasted text), finds our references in them and proposes what each line pays.
 * Only proposes: nothing is confirmed until the admin presses the button.
 */
export async function matchStatement(lines: string[]): Promise<StatementMatch[]> {
  const db = supabaseAdmin()
  const out: StatementMatch[] = []
  const cache = new Map<string, { id: string; ref: string; status: string } | null>()
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i]
    const refs = text.match(REF_RE)
    if (!refs) continue
    const base = refs[0].toUpperCase()
    if (!cache.has(base)) {
      const { data: q } = await db.from('quotations').select('id, booking_ref').ilike('booking_ref', base).maybeSingle()
      const { data: b } = q ? await db.from('bookings').select('id, booking_ref, payment_status').eq('quotation_id', q.id).maybeSingle() : { data: null }
      cache.set(base, b ? { id: b.id, ref: b.booking_ref, status: b.payment_status } : null)
    }
    const b = cache.get(base)
    if (!b) continue
    const suffix = /-BAL\b/i.test(text) ? 'Balance' : /-DEP\b/i.test(text) ? 'Deposit' : null
    const type: PayType = suffix || (b.status === 'Pending' ? 'Deposit' : 'Balance')
    const st = await paymentState(b.id)
    if (!st) continue
    const side = type === 'Deposit' ? st.deposit : st.balance
    const owed = Math.max(side.expected - side.received, 0)
    const open = type === 'Deposit' ? b.status === 'Pending' : b.status === 'Partially Paid'
    const nums = numbersIn(text)
    const found = nums.length ? nums.reduce((best, n) => (Math.abs(n - owed) < Math.abs(best - owed) ? n : best)) : null
    let result: StatementMatch['result'] = 'no-amount'
    if (!open) result = 'not-open'
    else if (found !== null) result = found >= owed * (1 - SHORT_TOLERANCE) ? (found > owed * (1 + SHORT_TOLERANCE) ? 'over' : 'exact') : 'short'
    out.push({ line: i + 1, text: text.slice(0, 200), bookingId: b.id, ref: b.ref, reference: payRef(b.ref, type), type, guest: st.customer.name, currency: st.currency, expected: owed, found, date: findDate(text), result })
  }
  return out
}

// Reads the text the bespoke form writes into enquiries.interests, so the admin screens can show it as labelled fields
// and work out dates from it. The text is built in app/bespoke/page.tsx; keep the two in step.

export type BriefRow = { label: string; value: string }

const clean = (v: string) => v.replace(/\s+/g, ' ').replace(/[.\s]+$/, '').trim()

function pick(text: string, re: RegExp): string {
  const m = text.match(re)
  return m ? clean(m[1]) : ''
}

export function parseBrief(interests: string | null | undefined) {
  const t = String(interests || '')
  const nightsRaw = pick(t, /DURATION:\s*(\d{1,3})\s*nights?/i)
  const nights = nightsRaw ? Math.min(Math.max(parseInt(nightsRaw, 10), 1), 90) : null
  const rows: BriefRow[] = [
    { label: 'Journey type', value: pick(t, /JOURNEY TYPE:\s*([^|\n]+)/i) },
    { label: 'Occasion', value: pick(t, /OCCASION:\s*([^|\n]+)/i) },
    { label: 'Experiences', value: pick(t, /EXPERIENCES:\s*([^\n]+)/i) },
    { label: 'Children ages', value: pick(t, /CHILDREN AGES:\s*([^\n]+)/i) },
    { label: 'Flights', value: pick(t, /FLIGHTS:\s*([^\n]+)/i) },
    { label: 'Arrangements', value: pick(t, /ARRANGEMENTS:\s*([^\n]+)/i) },
    { label: 'Accessibility needs', value: pick(t, /Needs:\s*([^\n]+)/) },
    { label: 'Accessibility notes', value: pick(t, /Notes:\s*([^\n]+)/) },
    { label: 'Dietary', value: pick(t, /DIETARY:\s*([^\n]+)/i) },
    { label: 'Total budget', value: pick(t, /TOTAL BUDGET:\s*([^\n]+)/i) },
    { label: 'Contact via', value: pick(t, /CONTACT VIA:\s*([^\n]+)/i) },
  ].filter(r => r.value && !/^(not specified|none|none selected|not provided)$/i.test(r.value))
  return { nights, rows }
}

// Trip end = departure day = arrival day + nights. Works on plain dates, so no time zone can shift the result by a day.
export function endDateFor(start: string | null | undefined, nights: number | null | undefined): string {
  if (!start || !nights || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return ''
  const [y, m, d] = start.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + nights))
  return dt.toISOString().slice(0, 10)
}

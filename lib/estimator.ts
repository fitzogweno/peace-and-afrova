/**
 * One estimator for the whole journey: the website form (live estimate) and the server (draft quote) both use this file,
 * so the guest sees the same lines the Journey Designer starts from. Change prices here and nowhere else.
 * All amounts are MUR and include 15% VAT, matching how the estimate was always shown.
 * Rates marked (set) were already in the old form. The rest are starting values: replace them with your real rates.
 */
export const ESTIMATE_VAT = 0.15

export const RATES = {
  accommodationPerRoomNight: {
    '5-Star Resort': 15000, // (set)
    'Boutique Hotel': 10000, // (set)
    'Private Villa': 30000, // (set)
    'Eco-Lodge': 8000, // (set)
  } as Record<string, number>,
  defaultAccommodationStyle: '5-Star Resort',
  // The guest's own per-night budget band (index matches the four options on the form) wins over the style when chosen.
  nightlyBudgetMid: [15000, 30000, 57500, 90000],
  // 'person' = priced per traveller, 'group' = one price for the party
  experiences: {
    'Helicopter Tours': { price: 25000, per: 'person' }, // (set, was flat)
    'Private Experiences': { price: 15000, per: 'group' }, // (set)
    'Ocean & Sailing': { price: 10000, per: 'group' }, // (set)
    'Wellness & Spa': { price: 8000, per: 'person' }, // (set, was flat)
    'Nature & Adventure': { price: 3000, per: 'person' },
    'Gastronomy': { price: 5000, per: 'person' },
    'Culture & Heritage': { price: 2500, per: 'person' },
    'Golf': { price: 6000, per: 'person' },
    'Celebrations': { price: 12000, per: 'group' },
  } as Record<string, { price: number; per: 'person' | 'group' }>,
  transferPerLeg: 2500, // per vehicle, arrival and departure = 2 legs (set: Rs 5,000 for the pair)
  seatsPerVehicle: 4,
  chauffeurPerDay: 6000,
  interIslandPerPersonPerIsland: 14000, // return flight for each island beyond the first
}

export const EXPERIENCE_NAMES = Object.keys(RATES.experiences)
export const ISLANDS = ['Mauritius', 'Seychelles', 'Reunion Island', 'Rodrigues']

export type EstimateInput = {
  destinations: string[]
  nights: number
  adults: number
  children: number
  hasHotel: boolean
  accommodationStyle: string
  nightlyBudgetIdx: number // -1 when none chosen
  experiences: string[]
  transfers: boolean
  chauffeur: boolean
}

export type EstimateLine = {
  key: string
  label: string // shown to the guest and used as the quote line description
  qty: number
  unit: number // MUR incl. VAT
}

const int = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

/** Cleans anything that came from a browser so the server never prices from raw input. */
export function sanitizeInput(raw: any): EstimateInput {
  const dests: string[] = Array.isArray(raw?.destinations) ? raw.destinations.filter((d: unknown) => ISLANDS.includes(String(d))) : []
  const exps: string[] = Array.isArray(raw?.experiences) ? raw.experiences.filter((e: unknown) => EXPERIENCE_NAMES.includes(String(e))) : []
  const style = RATES.accommodationPerRoomNight[String(raw?.accommodationStyle)] ? String(raw.accommodationStyle) : ''
  return {
    destinations: Array.from(new Set(dests)),
    nights: int(raw?.nights, 1, 60, 7),
    adults: int(raw?.adults, 1, 30, 2),
    children: int(raw?.children, 0, 30, 0),
    hasHotel: raw?.hasHotel === true,
    accommodationStyle: style,
    nightlyBudgetIdx: int(raw?.nightlyBudgetIdx, -1, 3, -1),
    experiences: Array.from(new Set(exps)),
    transfers: raw?.transfers === true,
    chauffeur: raw?.chauffeur === true,
  }
}

export function buildEstimate(input: EstimateInput) {
  const { nights, adults, children } = input
  const people = adults + children
  const lines: EstimateLine[] = []
  const notes: string[] = []

  // Accommodation: skipped when the guest already has a hotel.
  if (input.hasHotel) {
    notes.push('Accommodation is not included because you already have a hotel.')
  } else {
    const rooms = Math.max(1, Math.ceil(adults / 2)) + (children > 2 ? 1 : 0)
    let rate: number
    let style: string
    if (input.nightlyBudgetIdx >= 0) {
      rate = RATES.nightlyBudgetMid[input.nightlyBudgetIdx]
      style = input.accommodationStyle || 'Your nightly budget'
    } else if (input.accommodationStyle) {
      rate = RATES.accommodationPerRoomNight[input.accommodationStyle]
      style = input.accommodationStyle
    } else {
      rate = RATES.accommodationPerRoomNight[RATES.defaultAccommodationStyle]
      style = `${RATES.defaultAccommodationStyle} (assumed)`
      notes.push('No accommodation style chosen, so a 5-Star Resort is assumed.')
    }
    lines.push({
      key: 'stay',
      label: `Accommodation: ${style}, ${nights} night${nights === 1 ? '' : 's'} x ${rooms} room${rooms === 1 ? '' : 's'}`,
      qty: nights * rooms,
      unit: rate,
    })
  }

  for (const name of input.experiences) {
    const r = RATES.experiences[name]
    if (!r) continue
    const qty = r.per === 'person' ? people : 1
    lines.push({ key: `exp:${name}`, label: r.per === 'person' ? `${name} (per traveller)` : `${name} (private, whole party)`, qty, unit: r.price })
  }

  if (input.transfers) {
    const vehicles = Math.max(1, Math.ceil(people / RATES.seatsPerVehicle))
    lines.push({ key: 'transfers', label: `Airport transfers, arrival and departure (${vehicles} vehicle${vehicles === 1 ? '' : 's'})`, qty: vehicles * 2, unit: RATES.transferPerLeg })
  }

  if (input.chauffeur) {
    lines.push({ key: 'chauffeur', label: `Private chauffeur, ${nights} day${nights === 1 ? '' : 's'}`, qty: nights, unit: RATES.chauffeurPerDay })
  }

  const extraIslands = Math.max(0, input.destinations.length - 1)
  if (extraIslands > 0) {
    lines.push({ key: 'islands', label: `Inter-island flights (${extraIslands} extra island${extraIslands === 1 ? '' : 's'}, per traveller)`, qty: people * extraIslands, unit: RATES.interIslandPerPersonPerIsland })
  }

  const total = lines.reduce((s, l) => s + l.qty * l.unit, 0)
  return { lines, total, low: Math.round(total * 0.9), high: Math.round(total * 1.2), notes }
}

/** Quote lines for the Journey Designer: ex-VAT sell price per unit, with a rough supplier cost to be replaced by real rates. */
export function toQuoteItems(lines: EstimateLine[]) {
  return lines.map(l => {
    const sell = Math.round((l.unit / (1 + ESTIMATE_VAT)) * 100) / 100
    return { description: l.label, pax: l.qty, sell_price: sell, supplier_cost: Math.round(sell * 0.6 * 100) / 100 }
  })
}

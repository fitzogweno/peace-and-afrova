/**
 * One estimator for the whole journey: the website form (live estimate) and the server (draft quote) both use this file,
 * so the guest sees the same lines the Journey Designer starts from. Change prices here and nowhere else.
 * All amounts are MUR and include 15% VAT, matching how the estimate was always shown.
 *
 * Every rate below is stored as COST (what a subcontractor charges us) and the guest price is cost x MARKUP, rounded to Rs 50.
 * Costs come from the public market (Dec 2026): published operator, hotel and airline prices, taken as VAT-inclusive, and our own
 * catalog net costs (ex VAT, so x1.15) for transfers, chauffeur and shared sea trips. They are a ceiling: once a supplier gives
 * a net contract rate, put that number in the cost and the guest price follows.
 */
export const ESTIMATE_VAT = 0.15
export const MARKUP = 1.25 // our margin over the subcontractor's price

const sell = (cost: number) => Math.round((cost * MARKUP) / 50) * 50

export const COSTS = {
  accommodationPerRoomNight: {
    '5-Star Resort': 23700, // about USD 500: Outrigger "luxury from USD 500", Agoda average USD 585, Trip.com 5-star USD 1,250 at the top
    'Boutique Hotel': 11400, // about USD 240: 4-star averages USD 179 to 395 (Budget Your Trip, Agoda, Trip.com)
    'Private Villa': 25000, // 1 to 2 bedroom pool villa, EUR 300 to 560 a night (Villanovo, Heritage The Villas from EUR 300)
    'Eco-Lodge': 6650, // about USD 140: 3-star averages USD 105 to 168
  } as Record<string, number>,
  experiences: {
    'Helicopter Tours': { cost: 20000, per: 'person' }, // 45-minute flights Rs 18,720 to 22,120 (Corail, Super Holidays); 25 minutes Rs 13,000 to 19,800
    'Private Experiences': { cost: 12000, per: 'group' }, // private guided day Rs 5,000 to 9,000 per vehicle, private dinner Rs 5,850 to 6,850 a head
    'Ocean & Sailing': { cost: 6800 * (1 + ESTIMATE_VAT), per: 'person' }, // shared catamaran day: catalog net Rs 6,800 + VAT. A private boat (Rs 25,000 net and up) is a quote-time upgrade
    'Wellness & Spa': { cost: 5000, per: 'person' }, // resort spa 60-minute massage with facilities Rs 3,900 to 6,500
    'Nature & Adventure': { cost: 4500, per: 'person' }, // Casela safari or quad Rs 3,650 to 4,500, Bel Ombre quad about Rs 7,100
    'Gastronomy': { cost: 4500, per: 'person' }, // rum distillery menu about Rs 2,200, resort set dinner Rs 4,500 to 6,850
    'Culture & Heritage': { cost: 4000, per: 'person' }, // private guided Port Louis or north day, USD 111 to 175 a head
    'Golf': { cost: 8500, per: 'person' }, // 18 holes with cart: Anahita Rs 7,400 to 10,000, Paradis and Heritage similar
    'Celebrations': { cost: 13000, per: 'group' }, // private beach dinner for two with set-up, Rs 11,700 to 13,700
  } as Record<string, { cost: number; per: 'person' | 'group' }>,
  transferPerLeg: 1735 * (1 + ESTIMATE_VAT), // per vehicle: catalog Standard Car airport transfer net Rs 1,735 + VAT. Arrival and departure = 2 legs
  chauffeurPerDay: 3290 * (1 + ESTIMATE_VAT), // catalog Standard Car full day net Rs 3,290 + VAT. at the same markup an E-Class day is about Rs 12,400 and a BMW X5 day about Rs 14,900
  // Return flight per traveller from Mauritius (Air Mauritius and Air Seychelles economy fares with taxes, a little above the lowest fare)
  interIsland: { 'Rodrigues': 12500, 'Reunion Island': 16000, 'Seychelles': 26600 } as Record<string, number>,
  interIslandDefault: 16000,
}

export const RATES = {
  accommodationPerRoomNight: Object.fromEntries(
    Object.entries(COSTS.accommodationPerRoomNight).map(([k, v]) => [k, sell(v)])
  ) as Record<string, number>,
  defaultAccommodationStyle: '5-Star Resort',
  // 'person' = priced per traveller, 'group' = one price for the party
  experiences: Object.fromEntries(
    Object.entries(COSTS.experiences).map(([k, v]) => [k, { price: sell(v.cost), per: v.per }])
  ) as Record<string, { price: number; per: 'person' | 'group' }>,
  transferPerLeg: sell(COSTS.transferPerLeg),
  seatsPerVehicle: 4,
  chauffeurPerDay: sell(COSTS.chauffeurPerDay),
  interIsland: Object.fromEntries(
    Object.entries(COSTS.interIsland).map(([k, v]) => [k, sell(v)])
  ) as Record<string, number>,
  interIslandDefault: sell(COSTS.interIslandDefault),
}

// Nightly budget per accommodation style (MUR per room per night), used by the price slider on the bespoke form.
// Each style has its own realistic market range, so a guest choosing "Eco-Lodge" is never offered five-star prices.
// typicalLow..typicalHigh is the usual market range (shown as the highlighted part of the slider); max is the top of the slider,
// where the budget becomes open-ended ("and above"). These are the guest's own budget figures, so no markup is applied to them.
export const BUDGET_RANGES: Record<string, { min: number; typicalLow: number; typicalHigh: number; max: number; step: number }> = {
  'Eco-Lodge':      { min: 2500,  typicalLow: 4000,  typicalHigh: 12000, max: 18000, step: 500 },
  'Boutique Hotel': { min: 6000,  typicalLow: 9500,  typicalHigh: 22000, max: 33000, step: 500 },
  '5-Star Resort':  { min: 14000, typicalLow: 22000, typicalHigh: 52000, max: 78000, step: 1000 },
  'Private Villa':  { min: 12000, typicalLow: 20000, typicalHigh: 60000, max: 90000, step: 1000 },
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
  nightlyMin: number // -1 when the guest has not set a nightly budget
  nightlyMax: number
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
function nightlyRange(style: string, rawMin: unknown, rawMax: unknown) {
  const r = BUDGET_RANGES[style]
  const lo = Number(rawMin), hi = Number(rawMax)
  if (!r || !Number.isFinite(lo) || !Number.isFinite(hi) || lo < 0) return { nightlyMin: -1, nightlyMax: -1 }
  const min = Math.min(Math.max(lo, r.min), r.max)
  const max = Math.min(Math.max(hi, min), r.max)
  return { nightlyMin: min, nightlyMax: max }
}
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
    // A nightly budget only means something together with a style, because the ranges differ per style.
    ...nightlyRange(style, raw?.nightlyMin, raw?.nightlyMax),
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
    // A villa is priced whole (the budget slider says "whole villa"), so it is one unit per night until the party outgrows it.
    // Hotels are priced per room: two adults share a room, and three or more children need one more.
    const isVilla = input.accommodationStyle === 'Private Villa'
    const rooms = isVilla
      ? Math.max(1, Math.ceil(people / 8))
      : Math.min(people, Math.max(1, Math.ceil(adults / 2)) + (children > 2 ? 1 : 0))
    let rate: number
    let style: string
    if (input.nightlyMin >= 0) {
      rate = Math.round((input.nightlyMin + input.nightlyMax) / 2)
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
      label: `Accommodation: ${style}, ${nights} night${nights === 1 ? '' : 's'} x ${rooms} ${isVilla ? 'villa' : 'room'}${rooms === 1 ? '' : 's'} (for ${people} guest${people === 1 ? '' : 's'})`,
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

  // One return flight per traveller for each island after the first. Flights are priced from the Mauritius hub,
  // so when Mauritius is the extra island the other island's fare applies.
  input.destinations.slice(1).forEach(d => {
    const via = d === 'Mauritius' ? input.destinations[0] : d
    const unit = RATES.interIsland[via] ?? RATES.interIslandDefault
    lines.push({ key: `islands:${d}`, label: `Inter-island flights to ${d}, return (per traveller)`, qty: people, unit })
  })

  const total = lines.reduce((s, l) => s + l.qty * l.unit, 0)
  return { lines, total, low: Math.round(total * 0.9), high: Math.round(total * 1.2), notes }
}

/** Quote lines for the Journey Designer: ex-VAT sell price per unit and the supplier cost behind it (sell / MARKUP), to be replaced by real quotes. */
export function toQuoteItems(lines: EstimateLine[]) {
  return lines.map(l => {
    const exVat = Math.round((l.unit / (1 + ESTIMATE_VAT)) * 100) / 100
    return { description: l.label, pax: l.qty, sell_price: exVat, supplier_cost: Math.round((exVat / MARKUP) * 100) / 100 }
  })
}

/**
 * Master switch for tour operator activities (the DMC and concierge side of the business).
 *
 * OFF until the Tourism Authority has issued the Tourism Enterprise Licence. While it is off:
 *  - the public site shows only the online retail business,
 *  - every tour, transfer, booking, deposit, partner and client-portal page returns 404 (see proxy.ts),
 *  - every tour-related API route is refused with 403.
 *
 * To switch the DMC side on after the licence is issued: set NEXT_PUBLIC_TOUR_OPERATOR_ENABLED=true in Vercel and redeploy.
 */
export const TOUR_OPERATOR_ENABLED = process.env.NEXT_PUBLIC_TOUR_OPERATOR_ENABLED === 'true'

export const BUSINESS = {
  legalName: 'Peace and Afrova Group Company Limited',
  brn: 'C26240240',
  address: 'D-39 Cité Allée, Forest Side, Curepipe, 1743-10, Mauritius',
  email: 'fitzogweno@peaceandafrova.com',
  whatsappDisplay: '+230 5740 0125',
  whatsappNumber: '23057400125',
} as const

export const whatsappLink = (text: string) =>
  `https://wa.me/${BUSINESS.whatsappNumber}?text=${encodeURIComponent(text)}`

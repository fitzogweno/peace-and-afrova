import { BUSINESS } from './features'

export const SITE_URL = 'https://peaceandafrova.com'
export const SITE_NAME = 'Peace and Afrova'

export const HOME_TITLE = 'Peace and Afrova | Private Travel in Mauritius, Seychelles, Réunion and Rodrigues'
export const HOME_DESC =
  'Peace and Afrova is a destination management company in Mauritius. We design private, tailor-made journeys across Mauritius, Seychelles, Réunion and Rodrigues: private transfers, helicopter flights, boutique stays and one concierge from landing to departure.'

export const AREAS = [
  { name: 'Mauritius', slug: 'mauritius' },
  { name: 'Seychelles', slug: 'seychelles' },
  { name: 'Réunion', slug: 'reunion' },
  { name: 'Rodrigues', slug: 'rodrigues' },
] as const

const ORG_ID = `${SITE_URL}/#organization`
const SITE_ID = `${SITE_URL}/#website`

/** Organization and website entities, repeated on every page so each page is understood on its own. */
export function organizationGraph(tourOperator: boolean) {
  const org: Record<string, unknown> = {
    '@type': tourOperator ? 'TravelAgency' : 'Store',
    '@id': ORG_ID,
    name: SITE_NAME,
    legalName: BUSINESS.legalName,
    url: SITE_URL,
    logo: { '@type': 'ImageObject', url: `${SITE_URL}/brand/horizontal-colour.svg`, width: 766, height: 188 },
    image: `${SITE_URL}/opengraph-image.png`,
    email: 'hello@peaceandafrova.com',
    telephone: '+23057400125',
    identifier: { '@type': 'PropertyValue', propertyID: 'Business Registration Number (Mauritius)', value: BUSINESS.brn },
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'D-39 Cité Allée, Forest Side',
      addressLocality: 'Curepipe',
      postalCode: '1743-10',
      addressCountry: 'MU',
    },
    contactPoint: [{ '@type': 'ContactPoint', contactType: 'customer service', telephone: '+23057400125', email: 'hello@peaceandafrova.com', availableLanguage: ['English', 'French'] }],
  }
  if (tourOperator) {
    org.description = HOME_DESC
    org.foundingDate = '2026'
    org.knowsLanguage = ['en', 'fr']
    org.slogan = 'The Indian Ocean, on your own terms.'
    org.areaServed = AREAS.map((a) => ({ '@type': 'Place', name: a.name, url: `${SITE_URL}/destinations/${a.slug}` }))
    org.knowsAbout = ['Private travel in the Indian Ocean', 'Destination management in Mauritius', 'Private transfers', 'Helicopter tours', 'Honeymoon travel', 'Family travel', 'Island hopping between Mauritius, Rodrigues, Réunion and Seychelles']
    org.makesOffer = [
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Tailor-made private journeys', url: `${SITE_URL}/bespoke` } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Helicopter experiences', url: `${SITE_URL}/experiences` } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Signature journeys', url: `${SITE_URL}/journeys` } },
    ]
  }
  const site = { '@type': 'WebSite', '@id': SITE_ID, url: SITE_URL, name: SITE_NAME, inLanguage: 'en', publisher: { '@id': ORG_ID } }
  return { '@context': 'https://schema.org', '@graph': [org, site] }
}

export function breadcrumbs(items: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: `${SITE_URL}${it.path}` })),
  }
}

export function destinationSchema(d: { name: string; slug: string; description: string }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'TouristDestination',
    name: d.name,
    description: d.description,
    url: `${SITE_URL}/destinations/${d.slug}`,
    touristType: ['Honeymooners', 'Families', 'Couples', 'Luxury travellers'],
    isPartOf: { '@id': SITE_ID },
    provider: { '@id': ORG_ID },
  }
}

export function tripSchema(t: { name: string; slug: string; description: string; days: number; itinerary: { name: string; description: string }[] }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'TouristTrip',
    name: t.name,
    description: t.description,
    url: `${SITE_URL}/journeys/${t.slug}`,
    provider: { '@id': ORG_ID },
    itinerary: { '@type': 'ItemList', numberOfItems: t.itinerary.length, itemListElement: t.itinerary.map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: s.name, description: s.description })) },
    additionalProperty: { '@type': 'PropertyValue', name: 'Duration', value: `${t.days} days` },
  }
}

export function serviceSchema(s: { name: string; path: string; description: string; area: string }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: s.name,
    description: s.description,
    url: `${SITE_URL}${s.path}`,
    areaServed: { '@type': 'Place', name: s.area },
    provider: { '@id': ORG_ID },
  }
}

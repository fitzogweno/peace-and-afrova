import type { MetadataRoute } from 'next'
import { TOUR_OPERATOR_ENABLED } from '../lib/features'

const SITE = 'https://peaceandafrova.com'

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = TOUR_OPERATOR_ENABLED
    ? [
        '/', '/destinations', '/destinations/mauritius', '/destinations/seychelles', '/destinations/reunion', '/destinations/rodrigues',
        '/experiences', '/experiences/helicopter', '/experiences/reunion-helicopter', '/experiences/seychelles-helicopter',
        '/journeys', '/journeys/the-honeymoon-escape', '/journeys/the-family-island-hopper', '/journeys/the-private-island-discovery',
        '/bespoke', '/about', '/contact', '/partners', '/careers',
        '/policies/terms', '/policies/privacy', '/policies/legal',
      ]
    : ['/', '/about', '/contact', '/policies/terms', '/policies/privacy']
  const lastModified = new Date(process.env.NEXT_PUBLIC_SITE_UPDATED || '2026-12-31')
  const priority = (p: string) => (p === '/' ? 1 : p.startsWith('/destinations') || p.startsWith('/journeys') || p === '/bespoke' || p.startsWith('/experiences') ? 0.8 : p.startsWith('/policies') ? 0.3 : 0.6)
  return paths.map((path) => ({ url: `${SITE}${path === '/' ? '' : path}`, lastModified, changeFrequency: path === '/' ? 'weekly' as const : 'monthly' as const, priority: priority(path) }))
}

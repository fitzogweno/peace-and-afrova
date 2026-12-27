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
  return paths.map((path) => ({ url: `${SITE}${path === '/' ? '' : path}`, priority: path === '/' ? 1 : 0.7 }))
}

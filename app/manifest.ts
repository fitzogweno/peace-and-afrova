import type { MetadataRoute } from 'next'
import { TOUR_OPERATOR_ENABLED } from '../lib/features'

// Lets guests add the site to their home screen. start_url opens the portal, where the trip lives.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Peace and Afrova',
    short_name: 'P&A Trip',
    description: 'Your private Peace and Afrova itinerary, driver details and trip alerts.',
    start_url: TOUR_OPERATOR_ENABLED ? '/portal/login' : '/',
    scope: '/',
    display: 'standalone',
    background_color: '#F5F0E6',
    theme_color: '#4B2A48',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}

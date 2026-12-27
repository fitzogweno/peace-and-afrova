import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Signature Journeys',
  description: 'Thoughtfully designed itineraries for honeymooners, families and VIP guests across the Indian Ocean.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

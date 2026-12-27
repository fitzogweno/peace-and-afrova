import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Bespoke Travel',
  description: 'Tell us how you want to travel and we will design a private itinerary around you.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

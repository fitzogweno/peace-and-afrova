import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Destinations',
  description: 'Discover Mauritius, Seychelles, Réunion and Rodrigues through exceptional private experiences.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

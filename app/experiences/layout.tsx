import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Experiences',
  description: 'Private helicopter flights, island excursions and curated experiences across Mauritius, Seychelles and Réunion.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

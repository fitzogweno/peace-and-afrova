import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'About',
  description: 'Who we are and how we design private island travel with Swiss precision and Mauritian soul.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Travel Trade Partners',
  description: 'Register your DMC, hotel or travel business to collaborate with Peace and Afrova.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

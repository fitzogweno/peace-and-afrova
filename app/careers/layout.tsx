import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Careers',
  description: 'Join the Peace and Afrova team.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

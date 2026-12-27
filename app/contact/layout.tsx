import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Contact',
  description: 'Speak to the Peace and Afrova team about your journey.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

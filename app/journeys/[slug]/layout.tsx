import type { Metadata } from 'next'

const NAMES: Record<string, string> = {
  'the-honeymoon-escape': 'The Honeymoon Escape',
  'the-family-island-hopper': 'The Family Island Hopper',
  'the-private-island-discovery': 'The Private Island Discovery',
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const name = NAMES[slug]
  if (!name) return { title: 'Signature Journeys' }
  return { title: name, description: `${name}: a signature journey designed by Peace and Afrova.` }
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

import type { Metadata } from 'next'

const NAMES: Record<string, string> = { mauritius: 'Mauritius', seychelles: 'Seychelles', reunion: 'Réunion', rodrigues: 'Rodrigues' }

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const name = NAMES[slug]
  if (!name) return { title: 'Destination' }
  return { title: name, description: `Private experiences, stays and transfers in ${name}, designed around you.` }
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

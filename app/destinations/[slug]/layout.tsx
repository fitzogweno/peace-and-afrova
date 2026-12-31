import type { Metadata } from 'next'
import JsonLd from '../../components/JsonLd'
import { breadcrumbs, destinationSchema } from '../../../lib/seo'

const DEST: Record<string, { name: string; title: string; desc: string; facts: string }> = {
  mauritius: { name: 'Mauritius', title: 'Private Holidays in Mauritius', desc: 'Tailor-made trips to Mauritius: turquoise lagoons, white sand beaches and lush mountains, crafted by local experts.', facts: 'Capital Port Louis. Languages: English, French and Creole. Currency: Mauritian rupee. Best time to visit: May to December.' },
  seychelles: { name: 'Seychelles', title: 'Private Holidays in Seychelles', desc: 'Private island travel in Seychelles, designed around you.', facts: '' },
  reunion: { name: 'Réunion', title: 'Private Holidays in Réunion Island', desc: 'Volcanoes, cirques and dramatic landscapes: a wild playground for hikers, dreamers and adventurers.', facts: 'Capital Saint-Denis. Language: French. Currency: euro. Best time to visit: May to November.' },
  rodrigues: { name: 'Rodrigues', title: 'Private Holidays in Rodrigues Island', desc: 'An unspoilt gem with creole soul: untouched lagoons, slow living and warm-hearted locals.', facts: 'Capital Port Mathurin. Languages: English, French and Creole. Currency: Mauritian rupee. Best time to visit: May to November.' },
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const d = DEST[slug]
  if (!d) return { title: 'Destination' }
  const description = `${d.desc} Private transfers, boutique stays and one concierge, by Peace and Afrova.${d.facts ? ' ' + d.facts : ''}`.slice(0, 320)
  return { title: d.title, description, alternates: { canonical: `/destinations/${slug}` }, openGraph: { title: d.title, description, url: `/destinations/${slug}`, type: 'website', images: [{ url: '/opengraph-image.png', width: 1200, height: 630 }] } }
}

export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const d = DEST[slug]
  return (
    <>
      {d && (
        <JsonLd
          data={[
            destinationSchema({ name: d.name, slug, description: `${d.desc} ${d.facts}`.trim() }),
            breadcrumbs([{ name: 'Home', path: '/' }, { name: 'Destinations', path: '/destinations' }, { name: d.name, path: `/destinations/${slug}` }]),
          ]}
        />
      )}
      {children}
    </>
  )
}

import type { Metadata } from 'next'
import JsonLd from '../../components/JsonLd'
import { breadcrumbs, tripSchema } from '../../../lib/seo'

type Step = { name: string; description: string }
const J: Record<string, { name: string; days: number; where: string; desc: string; steps: Step[] }> = {
  'the-honeymoon-escape': {
    name: 'The Honeymoon Escape', days: 10, where: 'Mauritius',
    desc: 'A romantic island experience combining secluded stays, private dining, ocean adventures and unforgettable moments.',
    steps: [
      { name: 'Days 1 to 3: Arrival and Northern Coast', description: 'Private VIP airport transfer to your luxury resort, relaxing on the northern beaches and a private sunset catamaran cruise.' },
      { name: 'Days 4 to 6: The Wild South', description: 'Transfer to the south, a private helicopter tour over the Underwater Waterfall at Le Morne and a romantic dinner on a secluded beach.' },
      { name: 'Days 7 to 9: Secluded Luxury', description: 'A private villa with a dedicated butler and chef, couples spa treatments and private yoga sessions.' },
      { name: 'Day 10: Departure', description: 'A relaxed final morning before your private chauffeur takes you to the airport.' },
    ],
  },
  'the-family-island-hopper': {
    name: 'The Family Island Hopper', days: 12, where: 'Mauritius and Rodrigues',
    desc: 'A thoughtfully designed family adventure combining the luxurious resorts of Mauritius with the untouched, authentic beauty of Rodrigues.',
    steps: [
      { name: 'Days 1 to 4: Mauritius Family Fun', description: 'Kid-friendly resort amenities, a private glass-bottom boat tour and a family cooking class.' },
      { name: 'Days 5 to 8: Flight to Rodrigues', description: 'A short scenic flight to Rodrigues, a boutique eco-lodge, untouched lagoons, giant tortoises and a private island picnic.' },
      { name: 'Days 9 to 11: Beach and Nature', description: 'Family hiking to hidden waterfalls, snorkelling in the protected marine park and downtime by the pool.' },
      { name: 'Day 12: Return', description: 'Flight back to Mauritius to connect with your international departure.' },
    ],
  },
  'the-private-island-discovery': {
    name: 'The Private Island Discovery', days: 5, where: 'Mauritius',
    desc: 'An exclusive escape built around scenic flights, private transfers, ocean experiences and extraordinary landscapes.',
    steps: [
      { name: 'Days 1 to 2: Helicopter Arrival', description: 'A private helicopter transfers you from SSR Airport directly to your exclusive private island resort.' },
      { name: 'Days 3 to 4: Ocean and Air', description: 'A private yacht charter to explore hidden lagoons, followed by a scenic flight over the Black River Gorges.' },
      { name: 'Day 5: Departure', description: 'One last breakfast before your private transfer back to the airport.' },
    ],
  },
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const j = J[slug]
  if (!j) return { title: 'Signature Journeys' }
  const title = `${j.name}: ${j.days}-day private journey in ${j.where}`
  const description = `${j.desc} A ${j.days}-day signature journey in ${j.where}, designed and run by Peace and Afrova.`
  return { title, description, alternates: { canonical: `/journeys/${slug}` }, openGraph: { title, description, url: `/journeys/${slug}`, type: 'website', images: [{ url: '/opengraph-image.png', width: 1200, height: 630 }] } }
}

export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const j = J[slug]
  return (
    <>
      {j && (
        <JsonLd
          data={[
            tripSchema({ name: j.name, slug, description: j.desc, days: j.days, itinerary: j.steps.map((s) => ({ name: s.name, description: s.description })) }),
            breadcrumbs([{ name: 'Home', path: '/' }, { name: 'Journeys', path: '/journeys' }, { name: j.name, path: `/journeys/${slug}` }]),
          ]}
        />
      )}
      {children}
    </>
  )
}

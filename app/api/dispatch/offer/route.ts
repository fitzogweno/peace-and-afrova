import { NextResponse, connection } from 'next/server'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { isUuid } from '../../../../lib/html'
import { rateLimit } from '../../../../lib/rate-limit'
import { describeJob } from '../../../../lib/dispatch'

// A supplier opens their private offer link.
export async function GET(req: Request) {
  await connection()
  const limited = await rateLimit(req, 'offer-read', 120, 600)
  if (limited) return limited

  const token = new URL(req.url).searchParams.get('token')
  if (!isUuid(token)) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const db = supabaseAdmin()
  const { data: offer } = await db.from('dispatch_offers').select('job_id, status, expires_at, price, currency').eq('token', token).maybeSingle()
  if (!offer) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const expired = offer.status === 'sent' && Date.parse(offer.expires_at) <= Date.now()
  const status = expired ? 'expired' : offer.status
  const job = status === 'sent' ? await describeJob(db, offer.job_id) : null
  return NextResponse.json(
    { offer: { status, expiresAt: offer.expires_at, price: offer.price, currency: offer.currency }, job },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}

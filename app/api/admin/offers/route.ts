import { NextResponse } from 'next/server'
import { requireAdmin } from '../../../../lib/auth-admin'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { sendOfferToAll, sendTestOffer, type Offer } from '../../../../lib/marketing'
import { rateLimit } from '../../../../lib/rate-limit'

export const maxDuration = 60

export async function GET(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response
  const db = supabaseAdmin()
  const { count: subscribed } = await db.from('marketing_subscribers').select('id', { count: 'exact', head: true }).eq('status', 'subscribed')
  const { count: unsubscribed } = await db.from('marketing_subscribers').select('id', { count: 'exact', head: true }).eq('status', 'unsubscribed')
  const { data: campaigns } = await db.from('marketing_campaigns').select('id, subject, recipients, delivered, status, created_at').order('created_at', { ascending: false }).limit(15)
  return NextResponse.json({ subscribed: subscribed || 0, unsubscribed: unsubscribed || 0, campaigns: campaigns || [] }, { headers: { 'Cache-Control': 'no-store' } })
}

function clean(b: any): Offer | string {
  const subject = String(b.subject || '').trim().slice(0, 150)
  const heading = String(b.heading || '').trim().slice(0, 120)
  const body = String(b.body || '').trim().slice(0, 5000)
  if (!subject || !heading || body.length < 20) return 'Add a subject, a heading and some text.'
  const buttonUrl = String(b.buttonUrl || '').trim()
  const buttonLabel = String(b.buttonLabel || '').trim().slice(0, 40)
  if (buttonUrl && !/^https:\/\/(www\.)?peaceandafrova\.com(\/|$)/.test(buttonUrl)) return 'The button must link to a page on peaceandafrova.com.'
  return { subject, heading, body, buttonLabel: buttonLabel || null, buttonUrl: buttonUrl || null }
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response
  try {
    const b = await req.json()
    const offer = clean(b)
    if (typeof offer === 'string') return NextResponse.json({ error: offer }, { status: 400 })
    if (b.action === 'test') {
      const ok = await sendTestOffer(offer, auth.email)
      return NextResponse.json({ ok, sentTo: auth.email }, { status: ok ? 200 : 500 })
    }
    if (b.action === 'send') {
      if (b.confirm !== true) return NextResponse.json({ error: 'Confirmation missing' }, { status: 400 })
      // One real send per 10 minutes, so a double click or a retry can never mail everyone twice.
      const limited = await rateLimit(req, 'offers-send', 1, 600)
      if (limited) return limited
      const r = await sendOfferToAll(offer, auth.email)
      return NextResponse.json(r, { status: r.ok ? 200 : 400 })
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (err) {
    console.error('ADMIN OFFERS ERROR:', err)
    return NextResponse.json({ error: 'Could not process the request' }, { status: 500 })
  }
}

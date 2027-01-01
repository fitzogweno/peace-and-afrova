import { NextResponse } from 'next/server'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { getPortalUser } from '../../../../lib/portal-auth'
import { isSubscribed, subscribe, unsubscribeEmail } from '../../../../lib/marketing'

// The signed-in guest's own switch for "offers and travel ideas" emails. Verified email addresses only.
export async function GET(req: Request) {
  const user = await getPortalUser(req)
  if (!user || !user.confirmed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json({ subscribed: await isSubscribed(user.email) }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: Request) {
  const user = await getPortalUser(req)
  if (!user || !user.confirmed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = await req.json()
    if (body.subscribe === true) {
      const { data: c } = await supabaseAdmin().from('customers').select('full_name').eq('auth_id', user.id).maybeSingle()
      const r = await subscribe(user.email, c?.full_name && c.full_name !== 'Valued Guest' ? c.full_name : null, 'portal_switch')
      if (!r.ok) return NextResponse.json({ error: 'Could not update your choice' }, { status: 500 })
    } else {
      await unsubscribeEmail(user.email)
    }
    return NextResponse.json({ ok: true, subscribed: body.subscribe === true })
  } catch {
    return NextResponse.json({ error: 'Could not update your choice' }, { status: 500 })
  }
}

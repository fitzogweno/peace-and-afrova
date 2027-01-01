import { NextResponse } from 'next/server'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { getPortalUser, likeLiteral } from '../../../../lib/portal-auth'
import { subscribe } from '../../../../lib/marketing'

// Dashboard data for the signed-in customer. Also links the Supabase login to the customer record,
// but only once the email address is VERIFIED (otherwise anyone could register someone else's email and claim their trips).
export async function GET(req: Request) {
  const user = await getPortalUser(req)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!user.confirmed) {
    return NextResponse.json({ error: 'Please confirm your email address using the link we sent you, then sign in again.' }, { status: 403 })
  }

  const db = supabaseAdmin()
  // Details the guest typed on the sign-up form (kept by the sign-in provider until the email is verified).
  const typedName = typeof user.meta.full_name === 'string' ? user.meta.full_name.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
  let { data: customer } = await db.from('customers').select('id, full_name').eq('auth_id', user.id).maybeSingle()

  if (!customer) {
    const { data: existing } = await db
      .from('customers').select('id, full_name, auth_id').ilike('email', likeLiteral(user.email)).is('auth_id', null).limit(1).maybeSingle()
    if (existing) {
      await db.from('customers').update({ auth_id: user.id }).eq('id', existing.id)
      customer = { id: existing.id, full_name: existing.full_name }
    } else {
      const { data: created } = await db
        .from('customers').insert({ email: user.email, auth_id: user.id, full_name: typedName || 'Valued Guest' }).select('id, full_name').single()
      customer = created
    }
  }
  if (!customer) return NextResponse.json({ error: 'Could not load your account' }, { status: 500 })

  try {
    if (typedName && (!customer.full_name || customer.full_name === 'Valued Guest')) {
      await db.from('customers').update({ full_name: typedName }).eq('id', customer.id)
      customer = { ...customer, full_name: typedName }
    }
    // The offers tick-box from the sign-up form is acted on once, after the email is verified, then cleared so a later
    // "unsubscribe" is never undone by an old sign-up choice.
    if (user.meta.marketing_opt_in === true) {
      const r = await subscribe(user.email, customer.full_name === 'Valued Guest' ? null : customer.full_name, 'portal_signup')
      if (r.ok) await db.auth.admin.updateUserById(user.id, { user_metadata: { marketing_opt_in: false } })
    }
  } catch (err) {
    console.error('PORTAL SIGN-UP FOLLOW-UP FAILED:', err)
  }

  const { data: bookings } = await db
    .from('bookings')
    .select('*, quotations!inner ( enquiries!inner ( customer_id ) )')
    .eq('quotations.enquiries.customer_id', customer.id)
    .neq('payment_status', 'Pending')
    .order('travel_start', { ascending: true })

  return NextResponse.json({ customer, bookings: bookings || [] }, { headers: { 'Cache-Control': 'no-store' } })
}

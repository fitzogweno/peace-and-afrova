import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export type PortalUser = { id: string; email: string; confirmed: boolean; meta: Record<string, unknown> }

/** Verifies the customer's Supabase access token (Authorization: Bearer ...). */
export async function getPortalUser(req: Request): Promise<PortalUser | null> {
  const header = req.headers.get('authorization') || ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token) return null
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } }
  )
  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data.user?.email) return null
  return { id: data.user.id, email: data.user.email.toLowerCase(), confirmed: !!data.user.email_confirmed_at, meta: (data.user.user_metadata as Record<string, unknown>) || {} }
}

/** Returns the quotation id only if this signed-in customer owns the quote with that reference. */
export async function ownedQuotationId(db: SupabaseClient, userId: string, ref: string): Promise<string | null> {
  if (!ref) return null
  const { data } = await db
    .from('quotations')
    .select('id, enquiries!inner ( customers!inner ( auth_id ) )')
    .eq('booking_ref', ref)
    .eq('enquiries.customers.auth_id', userId)
    .maybeSingle()
  return data?.id ?? null
}

export const one = <T,>(v: T | T[] | null | undefined): T | undefined => (Array.isArray(v) ? v[0] : v ?? undefined)

/** Escapes % and _ so an email address is matched literally by ilike (otherwise "a_b@x.com" would also match "aXb@x.com"). */
export const likeLiteral = (value: string) => value.replace(/[\\%_]/g, '\\$&')

/**
 * Links a verified sign-in to the customer record that has the same email address (never to an unverified one, otherwise anyone
 * could register someone else's email and claim their trips). Lets a guest arrive from an email link and go straight to their trip.
 */
export async function linkCustomerByEmail(db: SupabaseClient, user: PortalUser): Promise<void> {
  if (!user.confirmed) return
  const { data: linked } = await db.from('customers').select('id').eq('auth_id', user.id).limit(1).maybeSingle()
  if (linked) return
  const { data: existing } = await db
    .from('customers').select('id').ilike('email', likeLiteral(user.email)).is('auth_id', null).limit(1).maybeSingle()
  if (existing) await db.from('customers').update({ auth_id: user.id }).eq('id', existing.id)
}

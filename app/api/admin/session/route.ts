import { NextResponse } from 'next/server'
import { requireAdmin } from '../../../../lib/auth-admin'
import { supabaseAdmin } from '../../../../lib/supabase-admin'

// The admin screens ask this one question: "is the signed-in user an administrator?"
// The answer comes from ADMIN_EMAILS (the same list every admin API route enforces), so the screen and the actions can never disagree.
// dbAdmin reports whether the same email is also in the admin_emails table. The database policies (RLS) use that table, so if it
// is false the admin screens that read the database directly will come back empty once the lockdown SQL is applied.
export async function GET(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  let dbAdmin: boolean | null = null // null = could not check
  try {
    const { data, error } = await supabaseAdmin().from('admin_emails').select('email')
    if (!error) dbAdmin = (data || []).some((r: { email: string }) => String(r.email).trim().toLowerCase() === auth.email)
  } catch { /* the table may not exist yet; the screen only uses this to show a notice */ }

  return NextResponse.json({ email: auth.email, dbAdmin }, { headers: { 'Cache-Control': 'no-store' } })
}

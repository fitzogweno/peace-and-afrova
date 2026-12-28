import { NextResponse } from 'next/server'
import { requireAdminOrCron } from '../../../../lib/auth-admin'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { advance } from '../../../../lib/dispatch'
import { errMsg } from '../../../../lib/errors'

export const maxDuration = 60

// Runs every 5 minutes (see .github/workflows/dispatch.yml). Accepting and declining already move jobs on instantly;
// this only handles the case where a supplier simply does not answer: the offer expires and goes to the next supplier.
export async function GET(req: Request) {
  const auth = await requireAdminOrCron(req)
  if (!auth.ok) return auth.response

  try {
    const db = supabaseAdmin()
    const { data: jobs, error } = await db.from('supplier_bookings')
      .select('id').in('dispatch_status', ['pending', 'offered']).limit(100)
    if (error) throw error

    const results: { job: string; state?: string; error?: string }[] = []
    for (const job of jobs || []) {
      try {
        const r = await advance(db, String(job.id))
        results.push({ job: String(job.id), state: r.state })
      } catch (e) {
        results.push({ job: String(job.id), error: errMsg(e) || 'failed' })
      }
    }
    return NextResponse.json({ checked: results.length, results })
  } catch (error) {
    console.error('DISPATCH CRON ERROR:', error)
    return NextResponse.json({ error: 'Dispatch run failed' }, { status: 500 })
  }
}

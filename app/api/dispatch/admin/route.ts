import { NextResponse } from 'next/server'
import { requireAdmin } from '../../../../lib/auth-admin'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { advance, VEHICLE_CLASSES } from '../../../../lib/dispatch'

// Admin controls for the engine: configure a supplier, nudge a job, restart a stuck job, or stop automatic dispatch for a job.
export async function POST(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  try {
    const b = await req.json()
    const db = supabaseAdmin()

    if (b.action === 'supplier') {
      if (!b.partnerId) return NextResponse.json({ error: 'partnerId required' }, { status: 400 })
      const classes = Array.isArray(b.vehicleClasses) && b.vehicleClasses.length
        ? b.vehicleClasses.filter((c: string) => (VEHICLE_CLASSES as readonly string[]).includes(c)) : null
      const expiry = typeof b.complianceExpiresAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.complianceExpiresAt) ? b.complianceExpiresAt : null
      const { error } = await db.from('partners')
        .update({ dispatch_enabled: !!b.dispatchEnabled, compliance_expires_at: expiry, vehicle_classes: classes })
        .eq('id', b.partnerId).eq('partner_type', 'transport')
      if (error) throw error
      return NextResponse.json({ success: true })
    }

    if (!b.jobId) return NextResponse.json({ error: 'jobId required' }, { status: 400 })

    if (b.action === 'run') {
      const r = await advance(db, String(b.jobId))
      return NextResponse.json({ success: true, state: r.state })
    }
    if (b.action === 'cancel') {
      const { error } = await db.rpc('dispatch_cancel', { p_job: String(b.jobId) })
      if (error) throw error
      return NextResponse.json({ success: true })
    }
    if (b.action === 'restart') {
      const { data: job } = await db.from('supplier_bookings').select('id, dispatch_status, driver_name').eq('id', b.jobId).maybeSingle()
      if (!job) return NextResponse.json({ error: 'Job not found' }, { status: 404 })
      if (job.driver_name || job.dispatch_status === 'assigned') return NextResponse.json({ error: 'This job already has a driver.' }, { status: 409 })
      // Forget earlier answers so suppliers who declined or timed out can be asked again.
      await db.from('dispatch_offers').delete().eq('job_id', String(b.jobId)).neq('status', 'accepted')
      await db.from('supplier_bookings').update({ dispatch_status: 'pending', dispatch_alerted_at: null }).eq('id', b.jobId)
      const r = await advance(db, String(b.jobId))
      return NextResponse.json({ success: true, state: r.state })
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (error: any) {
    console.error('DISPATCH ADMIN ERROR:', error)
    return NextResponse.json({ error: 'Action failed' }, { status: 500 })
  }
}

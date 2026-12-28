import { NextResponse } from 'next/server'
import { requireAdmin } from '../../../../lib/auth-admin'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { isUuid } from '../../../../lib/html'

const STATUSES = ['New', 'Reviewing', 'Shortlisted', 'Interview', 'Rejected', 'Hired']

/** List applications with the job title. */
export async function GET(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response
  const db = supabaseAdmin()
  const { data, error } = await db
    .from('applications')
    .select('id, job_id, full_name, email, phone, cover_letter, status, notes, cv_path, created_at, jobs(title)')
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) return NextResponse.json({ error: 'Could not load applications' }, { status: 500 })
  const rows = (data || []).map((a: any) => ({
    id: a.id, full_name: a.full_name, email: a.email, phone: a.phone, cover_letter: a.cover_letter,
    status: a.status || 'New', notes: a.notes || '', has_cv: !!a.cv_path, created_at: a.created_at,
    job_title: (Array.isArray(a.jobs) ? a.jobs[0]?.title : a.jobs?.title) || 'Position removed',
  }))
  return NextResponse.json({ applications: rows })
}

/** Update status or notes. */
export async function PATCH(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response
  const body = await req.json().catch(() => ({}))
  if (!isUuid(body.id)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  const patch: Record<string, unknown> = {}
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
    patch.status = body.status
    patch.reviewed_at = new Date().toISOString()
  }
  if (body.notes !== undefined) patch.notes = String(body.notes).slice(0, 2000)
  if (!Object.keys(patch).length) return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })
  const { error } = await supabaseAdmin().from('applications').update(patch).eq('id', body.id)
  if (error) return NextResponse.json({ error: 'Could not save' }, { status: 500 })
  return NextResponse.json({ success: true })
}

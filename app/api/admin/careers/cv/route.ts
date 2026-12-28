import { NextResponse } from 'next/server'
import { requireAdmin } from '../../../../../lib/auth-admin'
import { supabaseAdmin } from '../../../../../lib/supabase-admin'
import { isUuid } from '../../../../../lib/html'

/** Returns a 60 second download link for one applicant's CV. The bucket itself is private. */
export async function GET(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response
  const id = new URL(req.url).searchParams.get('id')
  if (!isUuid(id)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  const db = supabaseAdmin()
  const { data } = await db.from('applications').select('cv_path, full_name').eq('id', id).maybeSingle()
  if (!data?.cv_path) return NextResponse.json({ error: 'No CV on file' }, { status: 404 })
  const ext = data.cv_path.split('.').pop()
  const nice = `${String(data.full_name).replace(/[^A-Za-z0-9 ._-]/g, '').trim() || 'CV'} - CV.${ext}`
  const { data: signed, error } = await db.storage.from('cvs').createSignedUrl(data.cv_path, 60, { download: nice })
  if (error || !signed?.signedUrl) return NextResponse.json({ error: 'Could not open the CV' }, { status: 500 })
  return NextResponse.json({ url: signed.signedUrl })
}

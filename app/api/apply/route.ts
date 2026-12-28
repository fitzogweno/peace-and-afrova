import { NextResponse } from 'next/server'
import { Resend } from 'resend'
import { randomUUID } from 'crypto'
import { supabaseAdmin } from '../../../lib/supabase-admin'
import { rateLimit } from '../../../lib/rate-limit'
import { esc, isEmail, isUuid } from '../../../lib/html'
import { emailLayout } from '../../../lib/email-layout'
import { notifyAdmin, siteOrigin } from '../../../lib/notify'

const MAX_CV = 5 * 1024 * 1024
const TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}

/** The file's first bytes must match what its extension claims, so a renamed .exe or .html is refused. */
function looksLike(ext: string, b: Buffer): boolean {
  if (ext === 'pdf') return b.subarray(0, 5).toString('latin1') === '%PDF-'
  if (ext === 'docx') return b[0] === 0x50 && b[1] === 0x4b // zip container
  if (ext === 'doc') return b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0
  return false
}

const clean = (v: FormDataEntryValue | null, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

export async function POST(req: Request) {
  const limited = await rateLimit(req, 'careers', 3, 3600)
  if (limited) return limited

  let uploadedPath: string | null = null
  const db = supabaseAdmin()
  try {
    const form = await req.formData()

    // Honeypot: real people never see this field. Pretend success so bots learn nothing.
    if (clean(form.get('website'), 100)) return NextResponse.json({ success: true })

    const job_id = clean(form.get('job_id'), 60)
    const full_name = clean(form.get('full_name'), 120)
    const email = clean(form.get('email'), 254).toLowerCase()
    const phone = clean(form.get('phone'), 40)
    const cover_letter = String(form.get('cover_letter') ?? '').trim().slice(0, 5000)
    const cv = form.get('cv')

    if (!isUuid(job_id) || full_name.length < 2 || !cover_letter || !phone) {
      return NextResponse.json({ error: 'Please fill in every required field.' }, { status: 400 })
    }
    if (!isEmail(email)) return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 })

    // The job must exist and still be open.
    const { data: job } = await db.from('jobs').select('id, title, is_active').eq('id', job_id).maybeSingle()
    if (!job || job.is_active === false) {
      return NextResponse.json({ error: 'This position is no longer open.' }, { status: 400 })
    }

    const { data: dup } = await db.from('applications').select('id').eq('job_id', job_id).ilike('email', email).limit(1)
    if (dup && dup.length) {
      return NextResponse.json({ error: 'You have already applied for this position. We will be in touch if there is a fit.' }, { status: 400 })
    }

    // CV (optional). Stored in a private bucket; only the admin page can open it, through a short-lived link.
    let cv_path: string | null = null
    let cvName = ''
    if (cv instanceof File && cv.size > 0) {
      if (cv.size > MAX_CV) return NextResponse.json({ error: 'Your CV is larger than 5 MB. Please send a smaller file.' }, { status: 400 })
      const ext = (cv.name.split('.').pop() || '').toLowerCase()
      if (!TYPES[ext]) return NextResponse.json({ error: 'Your CV must be a PDF or Word document.' }, { status: 400 })
      const buffer = Buffer.from(await cv.arrayBuffer())
      if (!looksLike(ext, buffer)) {
        return NextResponse.json({ error: 'That file does not look like a real PDF or Word document.' }, { status: 400 })
      }
      const path = `${job_id}/${randomUUID()}.${ext}`
      const { error: upErr } = await db.storage.from('cvs').upload(path, buffer, { contentType: TYPES[ext], upsert: false })
      if (upErr) throw upErr
      uploadedPath = path
      cv_path = path
      cvName = cv.name.slice(0, 120)
    }

    const { error: dbError } = await db.from('applications').insert({
      job_id, full_name, email, phone, cover_letter, cv_path, status: 'New',
    })
    if (dbError) {
      if (uploadedPath) await db.storage.from('cvs').remove([uploadedPath]).catch(() => {})
      if ((dbError as any).code === '23505') {
        return NextResponse.json({ error: 'You have already applied for this position.' }, { status: 400 })
      }
      throw dbError
    }
    uploadedPath = null

    // Notifications never fail the application: it is already saved.
    const origin = siteOrigin()
    await Promise.allSettled([
      notifyAdmin(
        `New application: ${job.title}`,
        `${full_name} applied for ${job.title}.\nEmail: ${email}\nPhone: ${phone}\nCV: ${cv_path ? `attached (${cvName})` : 'not attached'}\n\nReview it: ${origin}/admin/careers`
      ),
      process.env.RESEND_API_KEY
        ? new Resend(process.env.RESEND_API_KEY).emails.send({
            from: 'Peace and Afrova <careers@peaceandafrova.com>',
            to: [email],
            subject: `We received your application: ${job.title}`,
            html: emailLayout({
              preheader: `Thank you for applying for ${job.title}.`,
              heading: 'Application received',
              bodyHtml: `<p style="margin:0 0 14px 0;">Dear ${esc(full_name.split(' ')[0])},</p>
                <p style="margin:0 0 14px 0;">Thank you for applying for <strong style="color:#1B4D3E;">${esc(job.title)}</strong>. A real person on our small team reads every application.</p>
                <p style="margin:0;">If there is a fit, we will contact you by email or phone. You do not need to do anything else.</p>`,
            }),
          })
        : Promise.resolve(),
    ])

    return NextResponse.json({ success: true })
  } catch (error: any) {
    if (uploadedPath) await db.storage.from('cvs').remove([uploadedPath]).catch(() => {})
    console.error('Application API Error:', error)
    return NextResponse.json({ error: 'Could not submit your application. Please try again.' }, { status: 500 })
  }
}

import { requireAdmin } from '../../../lib/auth-admin'
import { supabaseAdmin } from '../../../lib/supabase-admin'
import { esc, isEmail } from '../../../lib/html'
import { emailLayout } from '../../../lib/email-layout'
import { NextResponse } from 'next/server'
import { Resend } from 'resend'

export async function POST(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  try {
    const { driverEmail, driverName, bookingRef, jobLink } = await req.json()
    if (!isEmail(driverEmail) || typeof jobLink !== 'string' || !jobLink.startsWith('http')) {
      return NextResponse.json({ error: 'driverEmail and jobLink are required' }, { status: 400 })
    }
    const resend = new Resend(process.env.RESEND_API_KEY)

    // This link logs them in automatically
    const driverLink = jobLink

    await resend.emails.send({
      from: 'Peace and Afrova <bookings@peaceandafrova.com>',
      to: [driverEmail],
      subject: `New Job Assignment: ${bookingRef}`,
      html: emailLayout({
      preheader: `New job ${bookingRef}: open the details before you set off.`,
      heading: 'New job assignment',
      bodyHtml: `<p style="margin:0 0 14px 0;">Hello ${esc(driverName)},</p>
        <p style="margin:0 0 14px 0;">You have been assigned a new transfer or tour for booking <strong style="color:#1B4D3E;">${esc(bookingRef)}</strong>.</p>
        <p style="margin:0;">Open the button below to see the guest details, flight number and hotel pickup location.</p>`,
      button: { label: 'View my job details', url: driverLink },
      afterButtonHtml: 'This link is private to you. Please do not share it. Tap Accept on the page to confirm the job.',
      showFallbackLink: true,
    }),
    })

    return NextResponse.json({ success: true })
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
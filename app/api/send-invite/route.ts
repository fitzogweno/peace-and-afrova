import { requireAdmin } from '../../../lib/auth-admin'
import { supabaseAdmin } from '../../../lib/supabase-admin'
import { esc } from '../../../lib/html'
import { emailLayout } from '../../../lib/email-layout'
import { NextResponse } from 'next/server'
import { Resend } from 'resend'

export async function POST(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  try {
    const { clientEmail, clientName } = await req.json()
    const resend = new Resend(process.env.RESEND_API_KEY)

    const loginLink = `https://peaceandafrova.com/portal/login`

    await resend.emails.send({
      from: 'Peace and Afrova <bookings@peaceandafrova.com>',
      to: [clientEmail],
      subject: 'Welcome to the Peace and Afrova Private Portal',
      html: emailLayout({
      preheader: 'Your private portal is ready: past itineraries, travel documents and offers for your next visit.',
      heading: 'Welcome to your private portal',
      bodyHtml: `<p style="margin:0 0 14px 0;">Dear ${esc(clientName)},</p>
        <p style="margin:0 0 14px 0;">Welcome home. We hope your journey through Mauritius was extraordinary.</p>
        <p style="margin:0;">As a valued guest, we have created a private portal for you. There you can view your past itineraries, access your travel documents and unlock exclusive offers for your next visit.</p>`,
      button: { label: 'Open your private portal', url: loginLink },
      afterButtonHtml: 'Sign in with the email address you gave us. Choose "Email me a sign-in link" and no password is needed.',
      showSafetyBox: true,
    }),
    })

    return NextResponse.json({ success: true })
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
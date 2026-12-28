import { NextResponse } from 'next/server'
import { Resend } from 'resend'
import { requireAdmin } from '../../../../lib/auth-admin'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { esc } from '../../../../lib/html'
import { emailLayout } from '../../../../lib/email-layout'

export async function POST(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  try {
    const { applicationId, action } = await req.json() // action: 'approve' | 'reject'
    if (!applicationId || !['approve', 'reject'].includes(action)) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }

    const supabase = supabaseAdmin()
    const { data: application, error: fetchError } = await supabase
      .from('partner_applications')
      .select('*')
      .eq('id', applicationId)
      .single()
    if (fetchError || !application) {
      return NextResponse.json({ error: 'Application not found' }, { status: 404 })
    }

    // Idempotent: a second click must not create a duplicate partner or resend the email.
    if (application.status === 'approved' || application.status === 'rejected') {
      return NextResponse.json({ success: true, alreadyProcessed: true })
    }

    if (action === 'approve') {
      const { error: insertError } = await supabase.from('partners').insert({
        company_name: application.company_name,
        contact_name: application.contact_name,
        email: application.email,
        country_code: application.country_code,
        phone: application.phone,
        partner_type: application.partner_type,
        status: 'active',
      })
      if (insertError) throw insertError

      await supabase
        .from('partner_applications')
        .update({ status: 'approved', reviewed_at: new Date().toISOString() })
        .eq('id', applicationId)

      const resend = new Resend(process.env.RESEND_API_KEY)
      await resend.emails.send({
        from: 'Peace and Afrova <partners@peaceandafrova.com>',
        to: [application.email],
        subject: 'Welcome to the Peace and Afrova Partner Network',
        html: emailLayout({
          preheader: 'Your application to the Peace and Afrova Partner Network has been approved.',
          heading: 'Application approved',
          bodyHtml: `<p style="margin:0 0 14px 0;">Dear ${esc(application.contact_name)},</p>
            <p style="margin:0 0 14px 0;">We are pleased to welcome <strong style="color:#1B4D3E;">${esc(application.company_name)}</strong> to the Peace and Afrova Partner Network. Your application reference <strong>${esc(application.application_reference)}</strong> has been approved.</p>
            <p style="margin:0;">In the coming days you will receive a secure invitation link to your Partner Portal, where you can manage your services and availability and receive service requests.</p>`,
          showSafetyBox: true,
        }),
      })
    } else {
      await supabase
        .from('partner_applications')
        .update({ status: 'rejected', reviewed_at: new Date().toISOString() })
        .eq('id', applicationId)
    }

    return NextResponse.json({ success: true })
  } catch (error: any) {
    console.error('PARTNER APPROVAL ERROR:', error)
    return NextResponse.json({ error: 'Could not process the application' }, { status: 500 })
  }
}

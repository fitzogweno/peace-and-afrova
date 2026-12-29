import { NextResponse } from 'next/server'
import { logJourney } from '../../../../lib/journey-log'
import { Resend } from 'resend'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { esc } from '../../../../lib/html'
import { emailLayout } from '../../../../lib/email-layout'
import { errMsg } from '../../../../lib/errors'
import { guestCode } from '../../../../lib/guest-code'
import { sendTripPush } from '../../../../lib/push'

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization')
  const cronSecret = process.env.CRON_SECRET

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const supabase = supabaseAdmin()
  const resend = new Resend(process.env.RESEND_API_KEY)

  try {
    const oneDayAgo = new Date()
    oneDayAgo.setDate(oneDayAgo.getDate() - 1)
    const cutoffTime = oneDayAgo.toISOString()

    const { data: quotes, error } = await supabase
      .from('quotations')
      .select(`
        id,
        booking_ref,
        total,
        created_at,
        enquiries ( customers ( full_name, email ) )
      `)
      // Only proposals the client actually received (send-quote marks them 'Sent'), once each.
      // Before: every internal Draft, including auto-generated estimates, was emailed to the client every day.
      .eq('quote_status', 'Sent')
      .lt('sent_at', cutoffTime)
      .is('recovery_email_sent_at', null)

    if (error) throw error

    if (!quotes || quotes.length === 0) {
      return NextResponse.json({ success: true, message: 'No abandoned quotes to recover today.' })
    }

    let sent = 0
    for (const quote of quotes) {
      // FIXED: Safely extracting data from nested arrays
      const enquiry = Array.isArray(quote.enquiries) ? quote.enquiries[0] : quote.enquiries;
      const customer = Array.isArray(enquiry?.customers) ? enquiry.customers[0] : enquiry?.customers;

      if (!customer?.email) continue

      await resend.emails.send({
        from: 'Peace and Afrova <bookings@peaceandafrova.com>',
        to: [customer.email],
        subject: `Your private travel quote for ${quote.booking_ref} is still available`,
        html: emailLayout({
          preheader: `Your private proposal ${quote.booking_ref} is still available to review.`,
          heading: 'Your private proposal is still waiting',
          bodyHtml: `<p style="margin:0 0 14px 0;">Dear ${esc(customer.full_name)},</p>
            <p style="margin:0 0 14px 0;">We noticed you have not yet had a chance to review your personalised travel proposal, reference <strong style="color:#4B2A48;">${esc(quote.booking_ref)}</strong>.</p>
            <p style="margin:0;">Your quote is still available. Prices and availability can change, and we would love to help you secure your journey.</p>`,
          button: { label: 'Review your proposal', url: `https://peaceandafrova.com/portal/quote?ref=${encodeURIComponent(quote.booking_ref)}` },
          afterButtonHtml: 'Questions? Message us on WhatsApp or write to hello@peaceandafrova.com. This link opens your proposal directly, with no account needed.',
          showSafetyBox: true,
          guestCode: guestCode(quote.booking_ref),
        }),
      })

      // Same reminder on the guest's phone if they turned alerts on from the proposal page. Never blocks the email.
      await sendTripPush(quote.booking_ref, {
        title: 'Your proposal is still waiting',
        body: `Proposal ${quote.booking_ref} is ready to review. Tap to open it.`,
        url: `/portal/quote?ref=${encodeURIComponent(quote.booking_ref)}`,
        tag: 'quote-reminder',
      })

      await logJourney({ ref: quote.booking_ref, kind: 'reminder:recovery' })
      await supabase.from('quotations').update({ recovery_email_sent_at: new Date().toISOString() }).eq('id', (quote as any).id)
      sent++
    }

    return NextResponse.json({ success: true, recoveryEmailsSent: sent })
  } catch (error) {
    console.error('ABANDONED QUOTE CRON ERROR:', error)
    return NextResponse.json({ error: errMsg(error) }, { status: 500 })
  }
}
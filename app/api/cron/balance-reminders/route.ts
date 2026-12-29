import { NextResponse } from 'next/server'
import { logJourney } from '../../../../lib/journey-log'
import { Resend } from 'resend'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { esc } from '../../../../lib/html'
import { emailLayout } from '../../../../lib/email-layout'
import { BALANCE_DUE_DAYS } from '../../../../lib/pricing'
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
    // "Today" and the departure date are Mauritius dates (UTC+4), not server (UTC) dates.
    const target = new Date(Date.now() + BALANCE_DUE_DAYS * 86_400_000)
    const targetDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Indian/Mauritius' }).format(target)

    const { data: bookings, error } = await supabase
      .from('bookings')
      .select(`
        id,
        booking_ref,
        customer_name,
        total_amount,
        payment_status,
        quotations ( enquiries ( customers ( email ) ) )
      `)
      .eq('travel_start', targetDate)
      .eq('payment_status', 'Partially Paid') // a Pending (unpaid deposit) booking is not owed a balance reminder
      .is('balance_reminder_sent_at', null)   // never send the same reminder twice

    if (error) throw error

    if (!bookings || bookings.length === 0) {
      return NextResponse.json({ success: true, message: 'No balance reminders to send today.' })
    }

    let sent = 0
    for (const booking of bookings) {
      // FIXED: Safely unwrapping the nested objects to satisfy TypeScript
      const q = booking.quotations as any
      const quotation = Array.isArray(q) ? q[0] : q
      
      const e = quotation?.enquiries as any
      const enquiry = Array.isArray(e) ? e[0] : e
      
      const c = enquiry?.customers as any
      const customer = Array.isArray(c) ? c[0] : c
      
      const customerEmail = customer?.email

      if (!customerEmail) continue

      await resend.emails.send({
        from: 'Peace and Afrova <bookings@peaceandafrova.com>',
        to: [customerEmail],
        subject: `Final Balance Due: Your Trip ${booking.booking_ref} departs in 7 days`,
        html: emailLayout({
          preheader: `Your final balance for ${booking.booking_ref} is due now. Departure is in 7 days.`,
          heading: 'Your final balance is due',
          bodyHtml: `<p style="margin:0 0 14px 0;">Dear ${esc(booking.customer_name)},</p>
            <p style="margin:0 0 14px 0;">A friendly reminder that the final balance for your trip <strong style="color:#4B2A48;">${esc(booking.booking_ref)}</strong> is due now, as your departure is in 7 days.</p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;"><tr><td style="background:#FAF7F0;border-left:3px solid #C9A961;padding:14px 18px;font-size:14px;">Total trip cost: <strong style="color:#4B2A48;">Rs ${Number(booking.total_amount).toLocaleString('en-US')}</strong></td></tr></table>
            <p style="margin:0;">Open your private portal to complete the payment and unlock your final travel documents.</p>`,
          button: { label: 'Go to your portal', url: `https://peaceandafrova.com/portal/hub?ref=${encodeURIComponent(booking.booking_ref)}` },
          afterButtonHtml: 'You will be asked to sign in. Choose "Email me a sign-in link" and use the email address you gave us. No password is needed.',
          showSafetyBox: true,
          guestCode: guestCode(booking.booking_ref),
        }),
      })

      await sendTripPush(booking.booking_ref, {
        title: 'Your final balance is due',
        body: `Trip ${booking.booking_ref} departs in ${BALANCE_DUE_DAYS} days. Tap to complete your payment.`,
        url: `/portal/hub?ref=${encodeURIComponent(booking.booking_ref)}`,
        tag: 'balance-due',
      })

      await logJourney({ ref: booking.booking_ref, kind: 'reminder:balance' })
      const { error: markErr } = await supabase
        .from('bookings')
        .update({ balance_reminder_sent_at: new Date().toISOString() })
        .eq('id', (booking as any).id)
      if (markErr) console.error('Could not record balance reminder:', markErr)
      sent++
    }

    return NextResponse.json({ success: true, remindersSent: sent })
  } catch (error) {
    console.error('BALANCE REMINDER CRON ERROR:', error)
    return NextResponse.json({ error: errMsg(error) }, { status: 500 })
  }
}
import { NextResponse } from 'next/server'
import { Resend } from 'resend'
import { requireAdmin } from '../../../lib/auth-admin'
import { supabaseAdmin } from '../../../lib/supabase-admin'
import { esc } from '../../../lib/html'
import { emailLayout } from '../../../lib/email-layout'
import { guestCode } from '../../../lib/guest-code'

// Admin records that the final balance has been received. Previously anyone could call this and mark a trip Paid.
export async function POST(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  try {
    const { bookingId } = await req.json()
    if (!bookingId) return NextResponse.json({ error: 'bookingId required' }, { status: 400 })
    const supabase = supabaseAdmin()

    const { data: existing } = await supabase.from('bookings').select('payment_status').eq('id', bookingId).single()
    if (existing?.payment_status === 'Paid') return NextResponse.json({ success: true, alreadyPaid: true })

    const { data: booking, error } = await supabase
      .from('bookings')
      .update({ payment_status: 'Paid' })
      .eq('id', bookingId)
      .select('booking_ref, quotations ( enquiries ( customers ( full_name, email ) ) )')
      .single()
    if (error || !booking) throw error || new Error('Booking not found')

    const q: any = Array.isArray(booking.quotations) ? booking.quotations[0] : booking.quotations
    const e: any = Array.isArray(q?.enquiries) ? q.enquiries[0] : q?.enquiries
    const c: any = Array.isArray(e?.customers) ? e.customers[0] : e?.customers
    const ref = booking.booking_ref // taken from the database, not from the request body

    if (c?.email) {
      const resend = new Resend(process.env.RESEND_API_KEY)
      await resend.emails.send({
        from: 'Peace and Afrova <bookings@peaceandafrova.com>',
        to: [c.email],
        subject: 'Your Trip is Fully Confirmed - Peace and Afrova',
        html: emailLayout({
          preheader: 'We have received your final balance. Your journey is fully confirmed.',
          heading: 'Your journey is fully confirmed',
          bodyHtml: `<p style="margin:0 0 14px 0;">Dear ${esc(c.full_name)},</p>
            <p style="margin:0 0 14px 0;">We have received your final balance. Your journey with Peace and Afrova is now fully confirmed, and your full itinerary is available in your private portal.</p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 0 0;"><tr><td style="background:#FAF7F0;border-left:3px solid #1B4D3E;padding:16px 18px;font-size:14px;line-height:1.6;">
              <strong style="color:#1B4D3E;">Your chauffeur will be waiting for you.</strong><br>
              <span style="color:#4A4A4A;">Ten days before arrival, your itinerary unlocks your driver's WhatsApp number and plate number so you can coordinate directly.</span>
            </td></tr></table>`,
          button: { label: 'View your final itinerary', url: `https://peaceandafrova.com/portal/itinerary?ref=${encodeURIComponent(ref)}` },
          showSafetyBox: true,
          guestCode: guestCode(ref),
        }),
      })
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('PAY BALANCE ERROR:', error)
    return NextResponse.json({ error: 'Could not record the balance payment' }, { status: 500 })
  }
}

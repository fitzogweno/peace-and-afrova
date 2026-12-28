import { supabaseAdmin } from '../../../lib/supabase-admin'
import { esc } from '../../../lib/html'
import { NextResponse } from 'next/server'
import { Resend } from 'resend'
import { sendWhatsAppMessage } from '../../../lib/whatsapp'
import { rateLimit } from '../../../lib/rate-limit'
import { sendGuestAck } from '../../../lib/guest-ack'

const REF = /^[A-Za-z0-9-]{6,40}$/

// A guest sends a concierge request from the hub or the itinerary page (the itinerary is opened with the booking reference alone).
// The reference must belong to a real booking, the client name comes from our records, and the alerts go out only after the request is saved.
export async function POST(req: Request) {
  const limited = await rateLimit(req, 'concierge', 10, 3600)
  if (limited) return limited
  const blocked = await rateLimit(req, 'concierge-miss', 8, 3600, { peek: true })
  if (blocked) return blocked
  try {
    const { bookingRef: rawRef, requestType, requestDetails } = await req.json()
    const bookingRef = typeof rawRef === 'string' ? rawRef.trim() : ''
    if (!REF.test(bookingRef) || bookingRef.startsWith('DRAFT-') || String(requestType || '').length > 80 || String(requestDetails || '').length > 2000 ||
        !String(requestDetails || '').trim()) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }
    const supabase = supabaseAdmin()

    const { data: booking } = await supabase.from('bookings').select('booking_ref, customer_name, quotations ( enquiries ( customers ( email ) ) )').eq('booking_ref', bookingRef).maybeSingle()
    if (!booking) {
      await rateLimit(req, 'concierge-miss', 8, 3600) // count wrong references per visitor
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
    }
    const customerName = String(booking.customer_name || 'Client').slice(0, 120)

    const { error } = await supabase.from('concierge_requests').insert({
      booking_ref: booking.booking_ref,
      customer_name: customerName,
      request_type: requestType,
      request_details: requestDetails,
    })
    if (error) throw error

    const resend = new Resend(process.env.RESEND_API_KEY)
    const { error: mailError } = await resend.emails.send({
      from: 'Peace and Afrova <concierge@peaceandafrova.com>',
      to: [process.env.ADMIN_ALERT_EMAIL || 'hello@peaceandafrova.com'],
      subject: `Concierge request from ${customerName.replace(/[\r\n]/g, ' ')}`,
      html: `
        <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #1B4D3E;">New Concierge Request</h2>
          <p><strong>Client:</strong> ${esc(customerName)}</p>
          <p><strong>Booking Ref:</strong> ${esc(booking.booking_ref)}</p>
          <p><strong>Type:</strong> ${esc(requestType)}</p>
          <div style="background-color: #FAF7F0; padding: 20px; border-left: 4px solid #C9A961; margin: 20px 0;">
            <p style="margin: 0; font-style: italic;">"${esc(requestDetails)}"</p>
          </div>
        </div>
      `,
    })
    // The request is already saved (and shows in the admin desk), so a mail problem is logged, not shown to the guest.
    if (mailError) console.error('CONCIERGE EMAIL NOT SENT:', mailError)

    // Confirmation to the guest, to the address on our records.
    const bq: any = Array.isArray(booking.quotations) ? booking.quotations[0] : booking.quotations
    const be: any = Array.isArray(bq?.enquiries) ? bq.enquiries[0] : bq?.enquiries
    const bc: any = Array.isArray(be?.customers) ? be.customers[0] : be?.customers
    await sendGuestAck({
      to: bc?.email, name: customerName, bookingRef: booking.booking_ref,
      from: 'Peace and Afrova <concierge@peaceandafrova.com>',
      subject: `We have your concierge request (${booking.booking_ref})`,
      heading: 'Your concierge request is in',
      intro: 'Thank you. We have received your request, and your concierge will come back to you shortly.',
      details: [
        { label: 'Request', value: String(requestType || '') },
        { label: 'Details', value: String(requestDetails || '') },
      ],
      button: { label: 'Open your itinerary', path: `/portal/itinerary?ref=${encodeURIComponent(booking.booking_ref)}` },
    })

    const adminWhatsApp = process.env.ADMIN_WHATSAPP_NUMBER || ''
    const waMessage = `*New Concierge Request*\n\nClient: ${customerName}\nRef: ${booking.booking_ref}\nType: ${requestType}\n\nMessage: "${requestDetails}"`
    if (adminWhatsApp) await sendWhatsAppMessage(adminWhatsApp, waMessage)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('CONCIERGE REQUEST ERROR:', error)
    return NextResponse.json({ error: 'Could not send your request. Please try again.' }, { status: 500 })
  }
}

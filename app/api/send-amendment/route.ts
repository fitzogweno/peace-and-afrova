import { supabaseAdmin } from '../../../lib/supabase-admin'
import { logJourney } from '../../../lib/journey-log'
import { esc } from '../../../lib/html'
import { NextResponse } from 'next/server'
import { Resend } from 'resend'
import { rateLimit } from '../../../lib/rate-limit'
import { sendGuestAck } from '../../../lib/guest-ack'

const REF = /^[A-Za-z0-9-]{6,40}$/

// A guest asks us to tailor a proposal. The guest opens the quote from the emailed link, so the quote reference acts as the key (as in accept-quote).
// The reference must belong to a real, still-open quote, and the admin email is only sent after the request has actually been saved.
export async function POST(req: Request) {
  const limited = await rateLimit(req, 'amendment', 10, 3600)
  if (limited) return limited
  const blocked = await rateLimit(req, 'amendment-miss', 8, 3600, { peek: true })
  if (blocked) return blocked
  try {
    const body = await req.json()
    const quoteRef = typeof body.quoteRef === 'string' ? body.quoteRef.trim() : ''
    if (!REF.test(quoteRef) || quoteRef.startsWith('DRAFT-') || String(body.message || '').length > 2000 ||
        String(body.targetBudget || '').length > 60 || String(body.adjustmentType || '').length > 80) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }
    const supabase = supabaseAdmin()

    const { data: quote } = await supabase
      .from('quotations')
      .select('id, quote_status, enquiries ( customers ( full_name, email ) )')
      .eq('booking_ref', quoteRef)
      .maybeSingle()
    if (!quote) {
      await rateLimit(req, 'amendment-miss', 8, 3600) // count wrong references per visitor
      return NextResponse.json({ error: 'Quote not found' }, { status: 404 })
    }
    if (quote.quote_status === 'Accepted') {
      return NextResponse.json({ error: 'This proposal has already been accepted.' }, { status: 409 })
    }

    const e: any = Array.isArray(quote.enquiries) ? quote.enquiries[0] : quote.enquiries
    const c: any = Array.isArray(e?.customers) ? e.customers[0] : e?.customers
    const clientName = c?.full_name || 'Client' // from our records, never from the request

    const requestSummary = `Adjustment: ${body.adjustmentType}. Target Budget: ${body.targetBudget || 'Not specified'}. Notes: ${body.message}`
    const { data: updated, error: updateError } = await supabase
      .from('quotations')
      .update({ amendment_request: requestSummary, counter_offer_status: 'Pending' }) // Pending triggers the admin red alert
      .eq('id', quote.id)
      .neq('quote_status', 'Accepted')
      .select('id')
    if (updateError) throw updateError
    if (!updated || updated.length === 0) {
      return NextResponse.json({ error: 'This proposal can no longer be changed.' }, { status: 409 })
    }

    await logJourney({ ref: quoteRef, kind: 'tailor_requested', actor: 'guest', detail: `${body.adjustmentType || 'Change'}${body.targetBudget ? ', budget ' + body.targetBudget : ''}` })
    const resend = new Resend(process.env.RESEND_API_KEY)
    const { error: mailError } = await resend.emails.send({
      from: 'Peace and Afrova <bookings@peaceandafrova.com>',
      to: [process.env.ADMIN_ALERT_EMAIL || 'hello@peaceandafrova.com'],
      subject: `Proposal tailor request: ${quoteRef}`,
      html: `
        <div style="font-family: Georgia, serif; color: #1A1A1A; max-width: 600px; margin: 0 auto; padding: 40px 20px; background-color: #F5F0E6;">
          <div style="text-align: center; margin-bottom: 40px;">
            <h1 style="color: #4B2A48; font-size: 28px; margin-bottom: 10px; font-weight: normal;">Tailor Request</h1>
            <div style="width: 50px; height: 1px; background-color: #C9A961; margin: 0 auto;"></div>
          </div>
          <div style="background-color: #FFFFFF; padding: 40px; border: 1px solid #E5DFD3;">
            <p style="font-size: 16px; line-height: 1.6;">Client <strong>${esc(clientName)}</strong> has requested to tailor Quote <strong>${esc(quoteRef)}</strong>.</p>
            <div style="background-color: #FAF7F0; padding: 20px; border-left: 4px solid #C9A961; margin: 20px 0;">
              <p style="margin: 0 0 10px 0;"><strong>Target Budget:</strong> ${esc(body.targetBudget || 'Not specified')}</p>
              <p style="margin: 0 0 10px 0;"><strong>Requested Change:</strong> ${esc(body.adjustmentType)}</p>
              <p style="margin: 0;"><strong>Client's Message:</strong></p>
              <p style="margin: 0; font-style: italic; color: #4A4A4A;">"${esc(body.message)}"</p>
            </div>
            <div style="text-align: center; margin-top: 30px;">
              <a href="https://peaceandafrova.com/admin/bookings" style="background-color: #4B2A48; color: #FFFFFF; padding: 14px 28px; text-decoration: none; font-weight: bold; text-transform: uppercase; letter-spacing: 2px; font-size: 12px; display: inline-block;">
                Go to Operations Desk
              </a>
            </div>
          </div>
        </div>
      `,
    })
    // The request is already saved (and shows in the admin desk), so a mail problem is logged, not shown to the guest.
    if (mailError) console.error('AMENDMENT EMAIL NOT SENT:', mailError)

    // The guest gets a confirmation too, so they know it arrived. The address is the one on our records.
    await sendGuestAck({
      to: c?.email, name: c?.full_name, bookingRef: quoteRef,
      from: 'Peace and Afrova <bookings@peaceandafrova.com>',
      subject: `We have your request for proposal ${quoteRef}`,
      heading: 'We have your request',
      intro: `Thank you. We have received your request to tailor proposal ${quoteRef}, and a member of our team will come back to you by email.`,
      details: [
        { label: 'Requested change', value: String(body.adjustmentType || '') },
        { label: 'Target budget', value: String(body.targetBudget || '') },
        { label: 'Your message', value: String(body.message || '') },
      ],
      button: { label: 'Back to your proposal', path: `/portal/quote?ref=${encodeURIComponent(quoteRef)}` },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Amendment Error:', error)
    return NextResponse.json({ error: 'Could not send your request. Please try again.' }, { status: 500 })
  }
}

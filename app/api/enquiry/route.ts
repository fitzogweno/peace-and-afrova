import { esc, isEmail } from '../../../lib/html'
import { logJourney } from '../../../lib/journey-log'
import { makeRef } from '../../../lib/refs'
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { Resend } from 'resend'
import { rateLimit, clientIp } from '../../../lib/rate-limit'
import { verifyTurnstile } from '../../../lib/turnstile'
import { buildEstimate, sanitizeInput, toQuoteItems } from '../../../lib/estimator'
import { emailLayout } from '../../../lib/email-layout'
import { errMsg } from '../../../lib/errors'
import { endDateFor } from '../../../lib/brief'

export async function POST(req: Request) {
  const limited = await rateLimit(req, 'enquiry', 5, 3600)
  if (limited) return limited
  try {
    const data = await req.json()
    if (!(await verifyTurnstile(data.turnstileToken, clientIp(req)))) {
      return NextResponse.json({ error: 'Verification failed. Please refresh the page and try again.' }, { status: 400 })
    }
    
    // 1. Validate required fields
    if (data.website) return NextResponse.json({ success: true }) // honeypot: bots fill hidden fields
    if (!data.name || !isEmail(data.email) || !data.phone || String(data.name).length > 120 || String(data.phone).length > 40) {
      return NextResponse.json({ error: "Missing required contact fields." }, { status: 400 })
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!, 
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )
    const resend = new Resend(process.env.RESEND_API_KEY)

    // 2. Check if customer exists, if not, create them
    let customerId = null
    const { data: existingCustomer } = await supabase
      .from('customers')
      .select('id')
      .eq('email', data.email)
      .maybeSingle()

    if (existingCustomer) {
      customerId = existingCustomer.id
    } else {
      const { data: newCustomer, error: customerError } = await supabase
        .from('customers')
        .insert({ full_name: data.name, email: data.email, phone: data.phone, country: data.country })
        .select('id')
        .single()
      
      if (customerError) throw customerError
      customerId = newCustomer.id
    }

    // 3. Insert the Enquiry (and CAPTURE the returned ID for the auto-quote)
    const { data: enquiry, error: enquiryError } = await supabase
      .from('enquiries')
      .insert({
        customer_id: customerId,
        travel_start: data.travel_start,
        party_size: data.party_size,
        destination: data.destination,
        interests: data.interests,
        has_hotel: data.has_hotel,
        hotel_details: data.hotel_details,
        hotel_budget: data.hotel_budget,
        hotel_location: data.hotel_location,
        hotel_vibe: data.hotel_vibe,
        product_interest: data.product_interest
      })
      .select('id')
      .single()

    if (enquiryError) throw enquiryError
    await logJourney({ enquiryId: enquiry.id, kind: 'enquiry_received', actor: 'guest', detail: String(data.destination || '').slice(0, 80) })

    // =====================================================================
    // DRAFT QUOTE: one line for every choice the guest made. The estimate is rebuilt here from their selections,
    // never taken from the browser. The DRAFT- prefix cannot be accepted by the client (see /api/accept-quote).
    // =====================================================================
    let draftSummary = 'No draft quotation could be generated. Please build one from the brief.'
    // What the guest sees in their confirmation email. Stays null if the estimate could not be built.
    let guestPricing: { rows: { description: string; pax: number; amount: number }[]; total: number; low: number; high: number; notes: string[] } | null = null
    try {
      const est = buildEstimate(sanitizeInput(data.selections))
      if (est.lines.length > 0) {
        const items = toQuoteItems(est.lines)
        const subtotal = Math.round(items.reduce((a, it) => a + it.sell_price * it.pax, 0) * 100) / 100
        const vat = Math.round(subtotal * 0.15 * 100) / 100
        const total = Math.round((subtotal + vat) * 100) / 100

        const { data: draftQuote, error: quoteError } = await supabase
          .from('quotations')
          .insert({
            booking_ref: makeRef('DRAFT'),
            enquiry_id: enquiry.id,
            customer_id: customerId,
            travel_start: data.travel_start,
            // Trip end worked out from the nights the guest chose, so it is already filled in when you open the quote.
            travel_end: endDateFor(String(data.travel_start || ''), Number(data.selections?.nights) || null) || null,
            subtotal, vat, total,
            currency: 'MUR',
            quote_status: 'Draft'
          })
          .select('id')
          .single()
        if (quoteError) throw quoteError

        // vat_amount and total_line are required columns: leaving them out is what used to drop every line silently.
        const { error: itemsError } = await supabase.from('quotation_items').insert(
          items.map(it => ({
            quotation_id: draftQuote.id,
            description: it.description,
            pax: it.pax,
            supplier_cost: it.supplier_cost,
            sell_price: it.sell_price,
            vat_amount: Math.round(it.sell_price * it.pax * 0.15 * 100) / 100,
            total_line: Math.round(it.sell_price * it.pax * 100) / 100,
          }))
        )
        if (itemsError) {
          await supabase.from('quotations').delete().eq('id', draftQuote.id) // never leave an empty draft behind
          throw itemsError
        }
        guestPricing = {
          rows: items.map(it => ({ description: it.description, pax: it.pax, amount: Math.round(it.sell_price * it.pax * 1.15) })),
          total: Math.round(total), low: est.low, high: est.high, notes: est.notes,
        }
        // An older browser tab sends the budget as text only. The estimate then falls back to the standard rate, so say so.
        const sel = sanitizeInput(data.selections)
        const budgetNote = String(data.hotel_budget || '').trim() && sel.nightlyMin < 0 && !sel.hasHotel
          ? ` The guest gave a nightly budget of ${String(data.hotel_budget).slice(0, 40)} per room, but the accommodation line uses the standard ${sel.accommodationStyle || '5-Star Resort'} rate. Please adjust it.`
          : ''
        draftSummary = `A draft quotation with ${items.length} line${items.length === 1 ? '' : 's'} (about Rs ${Math.round(total).toLocaleString('en-US')} incl. VAT) was prepared from the guest's choices.${budgetNote}`
      }
    } catch (autoQuoteError) {
      // The enquiry itself is already saved, so a failed draft never loses the guest's request.
      console.error("Auto-Quote Generation Failed:", autoQuoteError)
      draftSummary = 'The automatic draft quotation FAILED. Build it by hand from the brief below.'
    }

    // 4. Send Email to YOU (Admin Alert)
    try {
      await resend.emails.send({
        from: 'Peace and Afrova <system@peaceandafrova.com>',
        to: ['hello@peaceandafrova.com'],
        subject: `🔔 New Journey Request: ${data.name}`,
        html: `
          <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2 style="color: #4B2A48;">New Bespoke Enquiry</h2>
            <p><strong>Client:</strong> ${esc(data.name)} (${esc(data.email)})</p>
            <p><strong>Destinations:</strong> ${esc(data.destination)}</p>
            <p><strong>Travel Date:</strong> ${esc(data.travel_start)}</p>
            <p><strong>Party:</strong> ${esc(data.party_size)}</p>
            <div style="background-color: #FAF7F0; padding: 15px; border-left: 4px solid #C9A961; margin: 20px 0;">
              <p style="margin: 0; white-space: pre-wrap;">${esc(data.interests)}</p>
            </div>
            <p style="color: #A3502F; font-weight: bold;">${esc(draftSummary)}</p>
            <a href="https://peaceandafrova.com/admin/quote?id=${esc(enquiry.id)}" style="background-color: #4B2A48; color: white; padding: 10px 20px; text-decoration: none; display: inline-block;">Open the Quote Builder</a>
          </div>
        `
      })
    } catch (err) {
      console.error("Admin email failed:", err)
    }

    // 5. Send Auto-Responder to CLIENT
    try {
      const first = String(data.name).split(' ')[0]
      await resend.emails.send({
        from: 'Peace and Afrova <hello@peaceandafrova.com>',
        to: [data.email],
        subject: `We have received your journey request, ${first}`,
        html: emailLayout({
          preheader: guestPricing
            ? `Your indicative price is about Rs ${guestPricing.total.toLocaleString('en-US')} including VAT. Your final quotation follows within 24 to 48 hours.`
            : 'Your Journey Designers are preparing your proposal. Expect to hear from us within 24 to 48 hours.',
          heading: 'Your journey has begun',
          bodyHtml: `
            <p style="margin:0 0 14px 0;">Dear ${esc(first)},</p>
            <p style="margin:0 0 14px 0;">Thank you for sharing your vision with us. Our Journey Designers are reviewing your preferences and preparing a tailored proposal.</p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;"><tr><td style="background:#FAF7F0;border-left:3px solid #C9A961;padding:16px 18px;font-size:14px;line-height:1.7;">
              <strong style="color:#4B2A48;">Your request</strong><br>
              Destinations: ${esc(data.destination)}<br>
              Travel date: ${esc(data.travel_start)}<br>
              Party: ${esc(data.party_size)}
            </td></tr></table>
            ${guestPricing ? `
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;font-size:14px;line-height:1.6;">
              <tr><td colspan="2" style="padding:0 0 8px 0;color:#4B2A48;font-weight:bold;">Your indicative price</td></tr>
              ${guestPricing.rows.map(r => `<tr><td style="padding:6px 12px 6px 0;border-top:1px solid #EEE8DA;">${esc(r.description)}${r.pax > 1 ? ` (x${r.pax})` : ''}</td><td align="right" style="padding:6px 0;border-top:1px solid #EEE8DA;white-space:nowrap;">Rs ${r.amount.toLocaleString('en-US')}</td></tr>`).join('')}
              <tr><td style="padding:10px 12px 6px 0;border-top:2px solid #C9A961;font-weight:bold;">Estimated total, incl. VAT</td><td align="right" style="padding:10px 0 6px 0;border-top:2px solid #C9A961;font-weight:bold;white-space:nowrap;">Rs ${guestPricing.total.toLocaleString('en-US')}</td></tr>
              <tr><td colspan="2" style="padding:4px 0 0 0;font-size:12px;color:#666;">Likely range: Rs ${guestPricing.low.toLocaleString('en-US')} to Rs ${guestPricing.high.toLocaleString('en-US')}. About US$ ${Math.round(guestPricing.total * 0.021079).toLocaleString('en-US')} at today's rate.</td></tr>
            </table>
            <p style="margin:0 0 14px 0;font-size:13px;color:#555;">This price is indicative and subject to availability. Your Journey Designer will confirm availability and send your final quotation, which you can accept online, within <strong>24 to 48 hours</strong>.</p>` : `
            <p style="margin:0 0 14px 0;">You can expect your personalised itinerary and quotation within <strong>24 to 48 hours</strong>.</p>`}
            <p style="margin:0 0 14px 0;">To add anything to your request, reply to this email or message us on WhatsApp.</p>
            <p style="margin:24px 0 0 0;">Warm regards,<br><strong>Your Journey Designers</strong><br>Peace and Afrova</p>`,
          showSafetyBox: true,
        }),
      })
    } catch (err) {
      console.error("Client auto-responder failed:", err)
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("ENQUIRY API ERROR:", error)
    return NextResponse.json({ error: errMsg(error) }, { status: 500 })
  }
}
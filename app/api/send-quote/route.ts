import { requireAdmin } from '../../../lib/auth-admin'
import { logJourney } from '../../../lib/journey-log'
import { supabaseAdmin } from '../../../lib/supabase-admin'
import { esc, isEmail } from '../../../lib/html'
import { emailLayout } from '../../../lib/email-layout'
import { NextResponse } from 'next/server'
import { Resend } from 'resend'
import { errMsg } from '../../../lib/errors'
import { guestCode } from '../../../lib/guest-code'
import { notifyProposalResult } from '../../../lib/proposal-update'

export async function POST(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  try {
    const resend = new Resend(process.env.RESEND_API_KEY)
    const body = await req.json()
    if (!isEmail(body.clientEmail) || typeof body.quoteRef !== 'string' || !body.quoteRef) {
      return NextResponse.json({ error: 'A valid client email and quote reference are required' }, { status: 400 })
    }
    
    // A DRAFT- reference is internal and the portal refuses it, so the guest would get a dead link. Save the quote first.
    if (body.quoteRef.startsWith('DRAFT-')) {
      return NextResponse.json({ error: 'Save the quote first so it gets its client reference, then send it.' }, { status: 400 })
    }

    // If the guest asked for changes, sending the revised proposal IS the answer: they get the tailored-proposal email and alert,
    // and the request closes itself. Nobody has to remember a second step.
    const { data: open } = await supabaseAdmin().from('quotations').select('id, counter_offer_status').eq('booking_ref', body.quoteRef).maybeSingle()
    if (open?.counter_offer_status === 'Pending') {
      const told = await notifyProposalResult(open.id, 'updated')
      if (!told.emailed) return NextResponse.json({ error: 'Email could not be sent. The guest request is still open.' }, { status: 500 })
      await supabaseAdmin().from('quotations')
        .update({ counter_offer_status: 'Accepted', quote_status: 'Sent', sent_at: new Date().toISOString(), recovery_email_sent_at: null })
        .eq('id', open.id)
      return NextResponse.json({ success: true, tailored: true })
    }

    // Default to English if no language provided
    const lang = body.language || 'EN'
    
    const subject = lang === 'FR' 
      ? `Votre Proposition de Voyage - Réf: ${body.quoteRef}`
      : `Your Travel Proposal - Ref: ${body.quoteRef}`

    const greeting = lang === 'FR' ? `Cher/Chère ${body.clientName},` : `Dear ${body.clientName},`
    const intro = lang === 'FR' 
      ? "Merci d'avoir choisi Peace and Afrova. Veuillez trouver votre proposition de voyage personnalisée prête pour votre examen."
      : "Thank you for choosing Peace and Afrova. Please find your personalised travel proposal ready for your review."
    const cta = lang === 'FR' ? "Voir Votre Proposition" : "View Your Proposal"

    // The proposal opens straight from this link with no sign-in. The reference in the link is the guest's private key.
    // Their portal account (pre-arrival forms, VIP pass) is optional and comes after they accept.
    const clientPortalLink = `https://peaceandafrova.com/portal/quote?ref=${encodeURIComponent(body.quoteRef)}`

    const fr = lang === 'FR'
    const html = emailLayout({
      lang: fr ? 'FR' : 'EN',
      preheader: fr ? `Votre proposition de voyage est prête. Réf. ${body.quoteRef}` : `Your travel proposal is ready to review. Ref. ${body.quoteRef}`,
      heading: fr ? 'Votre proposition de voyage est prête' : 'Your travel proposal is ready',
      bodyHtml: `<p style="margin:0 0 14px 0;">${esc(greeting)}</p><p style="margin:0 0 14px 0;">${esc(intro)}</p><p style="margin:0;color:#6B6B6B;font-size:13px;">${fr ? 'Référence' : 'Reference'}: <strong style="color:#4B2A48;">${esc(body.quoteRef)}</strong></p>`,
      button: { label: cta, url: clientPortalLink },
      afterButtonHtml: fr
        ? "Ce lien s'ouvre directement, sans compte ni mot de passe. Gardez-le privé : il donne accès à votre proposition."
        : 'This link opens your proposal directly, with no account or password. Please keep it private, as it gives access to your proposal.',
      showFallbackLink: false, showSafetyBox: true,
      guestCode: guestCode(body.quoteRef),
    })

    const { error } = await resend.emails.send({
      from: 'Peace and Afrova <bookings@peaceandafrova.com>',
      to: [body.clientEmail],
      subject: subject,
      html,
    })

    if (error) return NextResponse.json({ error: 'Email could not be sent' }, { status: 500 })

    // Record that the client has actually received the proposal. Abandoned-quote recovery only targets these.
    await supabaseAdmin()
      .from('quotations')
      .update({ quote_status: 'Sent', sent_at: new Date().toISOString() })
      .eq('booking_ref', body.quoteRef)
      .eq('quote_status', 'Draft')
    await logJourney({ ref: body.quoteRef, kind: 'proposal_sent', actor: 'admin' })

    return NextResponse.json({ success: true })
  } catch (error) {
    return NextResponse.json({ error: errMsg(error) }, { status: 500 })
  }
}
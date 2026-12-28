import { esc, isEmail } from '../../../lib/html'
import { emailLayout } from '../../../lib/email-layout'
import { supabaseAdmin } from '../../../lib/supabase-admin'
import { NextResponse } from 'next/server'
import { Resend } from 'resend'
import { rateLimit, clientIp } from '../../../lib/rate-limit'
import { verifyTurnstile } from '../../../lib/turnstile'
import { errMsg } from '../../../lib/errors'

export async function POST(req: Request) {
  const limited = await rateLimit(req, 'review', 3, 3600)
  if (limited) return limited
  try {
    const body = await req.json()
    if (!(await verifyTurnstile(body.turnstileToken, clientIp(req)))) {
      return NextResponse.json({ error: 'Verification failed. Please refresh the page and try again.' }, { status: 400 })
    }
    const rating = Number(body.rating)
    if (!isEmail(body.email) || !Number.isInteger(rating) || rating < 1 || rating > 5 ||
        String(body.client_name || '').length > 120 || String(body.review_text || '').length > 3000) {
      return NextResponse.json({ error: 'Invalid review' }, { status: 400 })
    }
    const resend = new Resend(process.env.RESEND_API_KEY)
    
    const supabase = supabaseAdmin()

    // 1. Save review
    const { error } = await supabase.from('reviews').insert({
      client_name: body.client_name,
      email: body.email,
      review_text: body.review_text,
      rating: body.rating
    })

    if (error) throw error

    // 2. Send "Thank You for Reviewing" Email with Products Link
    await resend.emails.send({
      from: 'Peace and Afrova <bookings@peaceandafrova.com>',
      to: [body.email],
      subject: 'Thank you for your review - Peace and Afrova',
      html: emailLayout({
        preheader: 'Thank you for taking the time to share your review.',
        heading: 'Thank you for your feedback',
        bodyHtml: `<p style="margin:0 0 14px 0;">Dear ${esc(body.client_name)},</p>
          <p style="margin:0 0 14px 0;">We are delighted to hear about your experience with us. Thank you for taking the time to share your review.</p>
          <p style="margin:0;">As a token of our appreciation, we have also subscribed you to our newsletter. To discover more of what Mauritius has to offer, explore our curated experiences.</p>`,
        button: { label: 'View our experiences', url: 'https://peaceandafrova.com/experiences' },
      }),
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Review API Error:", error)
    return NextResponse.json({ error: errMsg(error) }, { status: 500 })
  }
}
import { requireAdmin } from '../../../lib/auth-admin'
import { esc } from '../../../lib/html'
import { emailLayout } from '../../../lib/email-layout'
import { NextResponse } from 'next/server'
import { Resend } from 'resend'
import { errMsg } from '../../../lib/errors'
import { guestCode } from '../../../lib/guest-code'

export async function POST(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  try {
    const { bookingRef, clientEmail, clientName, updateType } = await req.json()
    const resend = new Resend(process.env.RESEND_API_KEY)

    const subjectMap: Record<string, string> = {
      'booked': 'Your Mauritian Experience is Confirmed',
      'paid': 'Your Trip is Fully Confirmed - Peace and Afrova'
    }

    const messageMap: Record<string, string> = {
      'booked': 'We have confirmed your suppliers and finalized your private arrangements.',
      'paid': 'We have received your final balance. Your journey is officially confirmed.'
    }

    await resend.emails.send({
      from: 'Peace and Afrova <bookings@peaceandafrova.com>',
      to: [clientEmail],
      subject: subjectMap[updateType] || 'Update on your trip',
      html: emailLayout({
        preheader: 'There is an update on your trip.',
        heading: 'An update on your trip',
        bodyHtml: `<p style="margin:0 0 14px 0;">Dear ${esc(clientName)},</p><p style="margin:0;">${messageMap[updateType] || 'There is an update on your trip.'}</p>`,
        button: { label: 'View your updated itinerary', url: `https://peaceandafrova.com/portal/quote?ref=${encodeURIComponent(bookingRef)}` },
        showSafetyBox: true,
        guestCode: guestCode(bookingRef),
      }),
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    return NextResponse.json({ error: errMsg(error) }, { status: 500 })
  }
}
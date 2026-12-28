import { Resend } from 'resend'
import { esc } from './html'
import { emailLayout } from './email-layout'
import { guestCode } from './guest-code'

const SITE = 'https://peaceandafrova.com'

/** What the guest asked for, shown back to them in a quote box. Values are escaped here. */
export type AckDetail = { label: string; value: string }

/**
 * Confirmation email to the guest after they send us a request (tailor a proposal, concierge). The address always comes from our
 * records, never from the request, and the email carries the booking's security code. Never throws: the request is already saved.
 */
export async function sendGuestAck(o: {
  to?: string | null
  name?: string | null
  bookingRef: string
  from: string
  subject: string
  heading: string
  intro: string
  details: AckDetail[]
  button: { label: string; path: string }
  footer?: string // replaces the closing line; the default says nothing more is needed
}): Promise<boolean> {
  try {
    if (!o.to || !process.env.RESEND_API_KEY) return false
    const rows = o.details
      .filter((d) => d.value && d.value.trim())
      .map((d) => `<p style="margin:0 0 8px 0;"><strong style="color:#1B4D3E;">${esc(d.label)}:</strong> ${esc(d.value)}</p>`)
      .join('')
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: o.from,
      to: [o.to],
      subject: o.subject.replace(/[\r\n]/g, ' '),
      html: emailLayout({
        preheader: o.intro,
        heading: o.heading,
        bodyHtml: `<p style="margin:0 0 14px 0;">Dear ${esc(o.name || 'guest')},</p>
          <p style="margin:0 0 14px 0;">${esc(o.intro)}</p>
          ${rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;"><tr><td style="background:#FAF7F0;border-left:3px solid #C9A961;padding:14px 18px;font-size:14px;line-height:1.6;">${rows}</td></tr></table>` : ''}
          <p style="margin:0;">Reference <strong style="color:#1B4D3E;">${esc(o.bookingRef)}</strong>. ${esc(o.footer || 'There is nothing else you need to do.')}</p>`,
        button: { label: o.button.label, url: `${SITE}${o.button.path}` },
        showSafetyBox: true,
        guestCode: guestCode(o.bookingRef),
      }),
    })
    if (error) { console.error('GUEST ACK NOT SENT:', error); return false }
    return true
  } catch (err) {
    console.error('GUEST ACK FAILED:', err)
    return false
  }
}

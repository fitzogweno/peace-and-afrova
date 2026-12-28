import { Resend } from 'resend'
import { sendWhatsAppMessage } from './whatsapp'
import { esc } from './html'
import { emailLayout } from './email-layout'

const FROM = 'Peace and Afrova <dispatch@peaceandafrova.com>'
export const siteOrigin = () => process.env.NEXT_PUBLIC_SITE_URL || 'https://peaceandafrova.com'

function shell(body: string, heading = 'Peace and Afrova', button?: { label: string; url: string }) {
  return emailLayout({ preheader: heading, heading, bodyHtml: body, button })
}

/** Email (and WhatsApp when configured) to a partner. Never throws: a failed notification must not undo the booking. */
export async function notifyPartner(
  partner: { email?: string | null; phone?: string | null; contact_name?: string | null; company_name?: string | null },
  subject: string, lines: string[], cta?: { label: string; url: string }
) {
  const text = lines.join('\n\n')
  const html = shell(
    `<p style="margin:0 0 14px 0;">Dear ${esc(partner.contact_name || partner.company_name || 'partner')},</p>` +
    lines.map((l) => `<p style="margin:0 0 14px 0;">${esc(l)}</p>`).join(''),
    subject,
    cta
  )
  const tasks: Promise<unknown>[] = []
  if (partner.email && process.env.RESEND_API_KEY) {
    tasks.push(new Resend(process.env.RESEND_API_KEY).emails.send({ from: FROM, to: [partner.email], subject, html }))
  }
  if (partner.phone) tasks.push(sendWhatsAppMessage(partner.phone, `${subject}\n\n${text}${cta ? `\n\n${cta.url}` : ''}`))
  const results = await Promise.allSettled(tasks)
  results.forEach((r) => { if (r.status === 'rejected') console.error('Partner notification failed:', r.reason) })
}

export async function notifyAdmin(subject: string, text: string) {
  const tasks: Promise<unknown>[] = []
  const to = process.env.ADMIN_ALERT_EMAIL
  if (to && process.env.RESEND_API_KEY) {
    tasks.push(new Resend(process.env.RESEND_API_KEY).emails.send({ from: FROM, to: [to], subject, html: shell(`<p style="margin:0;">${esc(text).replace(/\n/g, '<br/>')}</p>`, subject) }))
  }
  if (process.env.ADMIN_WHATSAPP_NUMBER) tasks.push(sendWhatsAppMessage(process.env.ADMIN_WHATSAPP_NUMBER, `${subject}\n\n${text}`))
  const results = await Promise.allSettled(tasks)
  results.forEach((r) => { if (r.status === 'rejected') console.error('Admin notification failed:', r.reason) })
}

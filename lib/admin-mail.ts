import { Resend } from 'resend'
import { esc } from './html'

/** A short plain notice to every admin address. Never throws: the guest's action has already succeeded. */
export async function notifyAdmins(subject: string, lines: string[], path = '/admin/payments'): Promise<void> {
  try {
    const to = (process.env.ADMIN_EMAILS || '').split(',').map((x) => x.trim()).filter(Boolean)
    if (!to.length || !process.env.RESEND_API_KEY) return
    const origin = process.env.NEXT_PUBLIC_SITE_URL || 'https://peaceandafrova.com'
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;line-height:1.55;max-width:560px">${lines.map((l) => `<p style="margin:0 0 10px 0">${esc(l)}</p>`).join('')}<p style="margin:16px 0 0 0"><a href="${origin}${path}" style="color:#A3502F">Open in the admin</a></p></div>`
    await new Resend(process.env.RESEND_API_KEY).emails.send({ from: 'Peace and Afrova <bookings@peaceandafrova.com>', to, subject: subject.replace(/[\r\n]/g, ' '), html })
  } catch (e) {
    console.error('ADMIN NOTICE FAILED:', e)
  }
}

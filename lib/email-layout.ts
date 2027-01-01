import { esc } from './html'

/**
 * One professional layout for every email the platform sends (guest emails through Resend, and the sign-in emails
 * that Supabase sends). Table based with inline styles so it renders the same in Gmail, Outlook, Apple Mail and Zoho.
 * No images: many mail apps block them, so the header is a wordmark that always shows.
 * Callers pass bodyHtml already escaped (use esc() on anything a guest typed).
 */
const C = { green: '#4B2A48', gold: '#C9A961', cream: '#F5F0E6', ink: '#1A1A1A', muted: '#6B6B6B', line: '#E5DFD3', warn: '#FAF7F0' }
const SERIF = "Georgia, 'Times New Roman', serif"
const SANS = "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"

const FOOTER = {
  EN: {
    auto: 'This is an automated message. Please do not reply to it. For help, write to',
    unsub: 'You are receiving this because you asked to hear about offers and travel ideas.',
    unsubLink: 'Unsubscribe',
    legal: 'Peace and Afrova Group Company Limited, BRN C26240240',
    addr: 'D-39 Cité Allée, Forest Side, Curepipe 1743-10, Mauritius',
    safe: 'Peace and Afrova will never ask for your password, card details or a bank transfer to a new account by email. Genuine emails come only from an address ending @peaceandafrova.com.',
    safeTitle: 'Stay safe',
    fallback: 'If the button does not work, copy this link into your browser:',
    codeTitle: 'Your security code',
    codeText: 'Every genuine email and alert about this booking shows this code. If a message about your booking does not, do not pay or reply. Write to hello@peaceandafrova.com instead.',
  },
  FR: {
    auto: 'Ceci est un message automatique. Merci de ne pas y répondre. Pour toute aide, écrivez à',
    unsub: 'Vous recevez ce message car vous avez demandé à recevoir nos offres et idées de voyage.',
    unsubLink: 'Se désabonner',
    legal: 'Peace and Afrova Group Company Limited, BRN C26240240',
    addr: 'D-39 Cité Allée, Forest Side, Curepipe 1743-10, Maurice',
    safe: "Peace and Afrova ne vous demandera jamais votre mot de passe, vos données de carte ou un virement vers un nouveau compte par e-mail. Les messages authentiques proviennent uniquement d'une adresse se terminant par @peaceandafrova.com.",
    safeTitle: 'Restez prudent',
    fallback: "Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :",
    codeTitle: 'Votre code de sécurité',
    codeText: "Chaque message authentique concernant cette réservation affiche ce code. S'il est absent, ne payez pas et ne répondez pas. Écrivez-nous à hello@peaceandafrova.com.",
  },
} as const

export type EmailOptions = {
  lang?: 'EN' | 'FR'
  preheader: string          // the grey preview line shown next to the subject in the inbox
  heading: string
  bodyHtml: string           // trusted HTML, already escaped
  button?: { label: string; url: string }
  afterButtonHtml?: string   // small print under the button
  showFallbackLink?: boolean // print the raw link under the button
  showSafetyBox?: boolean    // the "Stay safe" panel (on by default for sign-in emails)
  guestCode?: string         // the booking's security code (lib/guest-code.ts); shown in its own panel when given
  unsubscribeUrl?: string    // marketing emails only: adds the reason-you-got-this line and an unsubscribe link
}

export function emailLayout(o: EmailOptions): string {
  const L = FOOTER[o.lang === 'FR' ? 'FR' : 'EN']
  const button = o.button ? `
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 8px 0;">
          <tr><td align="center" bgcolor="${C.gold}" style="border-radius:2px;">
            <a href="${esc(o.button.url)}" target="_blank" style="display:inline-block;padding:15px 34px;font-family:${SANS};font-size:13px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${C.green};text-decoration:none;">${esc(o.button.label)}</a>
          </td></tr>
        </table>` : ''
  const fallback = o.button && o.showFallbackLink ? `
        <p style="margin:18px 0 0 0;font-family:${SANS};font-size:12px;line-height:1.6;color:${C.muted};">${esc(L.fallback)}<br><a href="${esc(o.button.url)}" style="color:${C.green};word-break:break-all;">${esc(o.button.url)}</a></p>` : ''
  const code = o.guestCode ? `
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;">
          <tr><td style="background:${C.warn};border-left:3px solid ${C.green};padding:16px 18px;">
            <p style="margin:0 0 6px 0;font-family:${SANS};font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:${C.green};">${esc(L.codeTitle)}</p>
            <p style="margin:0 0 8px 0;font-family:'Courier New',Courier,monospace;font-size:22px;letter-spacing:4px;font-weight:700;color:${C.green};">${esc(o.guestCode)}</p>
            <p style="margin:0;font-family:${SANS};font-size:13px;line-height:1.6;color:#4A4A4A;">${esc(L.codeText)}</p>
          </td></tr>
        </table>` : ''
  const safety = o.showSafetyBox ? `
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:32px;">
          <tr><td style="background:${C.warn};border-left:3px solid ${C.gold};padding:16px 18px;">
            <p style="margin:0 0 6px 0;font-family:${SANS};font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:${C.green};">${esc(L.safeTitle)}</p>
            <p style="margin:0;font-family:${SANS};font-size:13px;line-height:1.6;color:#4A4A4A;">${esc(L.safe)}</p>
          </td></tr>
        </table>` : ''

  return `<!DOCTYPE html>
<html lang="${o.lang === 'FR' ? 'fr' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${esc(o.heading)}</title>
</head>
<body style="margin:0;padding:0;background:${C.cream};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.cream};font-size:1px;line-height:1px;">${esc(o.preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.cream}" style="background:${C.cream};">
  <tr><td align="center" style="padding:32px 12px;">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
      <tr><td bgcolor="${C.green}" style="background:${C.green};padding:30px 40px;text-align:left;">
        <div style="font-family:${SERIF};font-size:24px;letter-spacing:1px;color:#FFFFFF;">Peace and Afrova</div>
        <div style="width:48px;height:2px;background:${C.gold};margin-top:12px;font-size:0;line-height:0;">&nbsp;</div>
      </td></tr>
      <tr><td bgcolor="#FFFFFF" style="background:#FFFFFF;padding:40px 40px 36px 40px;border-left:1px solid ${C.line};border-right:1px solid ${C.line};">
        <h1 style="margin:0 0 18px 0;font-family:${SERIF};font-size:26px;line-height:1.25;font-weight:normal;color:${C.green};">${esc(o.heading)}</h1>
        <div style="font-family:${SANS};font-size:15px;line-height:1.7;color:${C.ink};">${o.bodyHtml}</div>${button}${o.afterButtonHtml ? `
        <div style="font-family:${SANS};font-size:13px;line-height:1.6;color:${C.muted};">${o.afterButtonHtml}</div>` : ''}${fallback}${code}${safety}
      </td></tr>
      <tr><td style="padding:24px 40px 8px 40px;border:1px solid ${C.line};border-top:0;background:#FFFFFF;">
        <p style="margin:0;font-family:${SANS};font-size:12px;line-height:1.6;color:${C.muted};">${esc(L.auto)} <a href="mailto:hello@peaceandafrova.com" style="color:${C.green};">hello@peaceandafrova.com</a>.</p>${o.unsubscribeUrl ? `
        <p style="margin:10px 0 0 0;font-family:${SANS};font-size:12px;line-height:1.6;color:${C.muted};">${esc(L.unsub)} <a href="${esc(o.unsubscribeUrl)}" style="color:${C.green};">${esc(L.unsubLink)}</a></p>` : ''}
      </td></tr>
      <tr><td align="center" style="padding:20px 20px 0 20px;">
        <p style="margin:0;font-family:${SANS};font-size:11px;line-height:1.7;color:#8A8A8A;">${esc(L.legal)}<br>${esc(L.addr)}</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`
}

import { Resend } from 'resend'
import { supabaseAdmin } from './supabase-admin'
import { emailLayout } from './email-layout'
import { esc } from './html'

const SITE = 'https://peaceandafrova.com'
const FROM = 'Peace and Afrova <hello@peaceandafrova.com>'

/** The exact wording the guest agreed to. Stored with the consent so we can always show what they accepted. */
export const CONSENT_TEXT = 'Send me occasional offers and travel ideas by email. I can unsubscribe at any time.'

export const unsubscribeUrl = (token: string) => `${SITE}/unsubscribe?t=${encodeURIComponent(token)}`

export type SubscribeResult = { ok: boolean; changed: boolean }

/**
 * Records consent. Idempotent: someone already subscribed is left alone (no second welcome email).
 * Someone who had unsubscribed is only re-subscribed by an explicit new opt-in (a checkbox they ticked or the portal switch).
 */
export async function subscribe(email: string, name: string | null, source: string): Promise<SubscribeResult> {
  try {
    const db = supabaseAdmin()
    const addr = email.trim().toLowerCase()
    if (!addr) return { ok: false, changed: false }
    const { data: row } = await db.from('marketing_subscribers').select('id, status, unsubscribe_token').ilike('email', addr.replace(/[\\%_]/g, '\\$&')).maybeSingle()
    if (row?.status === 'subscribed') return { ok: true, changed: false }
    let token = row?.unsubscribe_token as string | undefined
    if (row) {
      const { error } = await db.from('marketing_subscribers').update({ status: 'subscribed', consent_at: new Date().toISOString(), consent_text: CONSENT_TEXT, source, unsubscribed_at: null, full_name: name || undefined }).eq('id', row.id)
      if (error) throw error
    } else {
      const { data, error } = await db.from('marketing_subscribers').insert({ email: addr, full_name: name, source, consent_text: CONSENT_TEXT }).select('unsubscribe_token').single()
      if (error) throw error
      token = data.unsubscribe_token
    }
    await sendWelcome(addr, name, token!)
    return { ok: true, changed: true }
  } catch (err) {
    console.error('MARKETING SUBSCRIBE FAILED:', err)
    return { ok: false, changed: false }
  }
}

export async function unsubscribeByToken(token: string): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(token)) return false
  const { data, error } = await supabaseAdmin().from('marketing_subscribers')
    .update({ status: 'unsubscribed', unsubscribed_at: new Date().toISOString() }).eq('unsubscribe_token', token).select('id')
  return !error && !!data?.length
}

export async function unsubscribeEmail(email: string): Promise<void> {
  await supabaseAdmin().from('marketing_subscribers')
    .update({ status: 'unsubscribed', unsubscribed_at: new Date().toISOString() }).ilike('email', email.trim().toLowerCase().replace(/[\\%_]/g, '\\$&'))
}

export async function isSubscribed(email: string): Promise<boolean> {
  const { data } = await supabaseAdmin().from('marketing_subscribers').select('status').ilike('email', email.trim().toLowerCase().replace(/[\\%_]/g, '\\$&')).maybeSingle()
  return data?.status === 'subscribed'
}

async function sendWelcome(to: string, name: string | null, token: string): Promise<void> {
  if (!process.env.RESEND_API_KEY) return
  try {
    const first = (name || '').trim().split(/\s+/)[0]
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: FROM, to: [to], subject: 'Welcome to Peace and Afrova',
      headers: listHeaders(token),
      html: emailLayout({
        preheader: 'Private journeys across Mauritius, Seychelles, Réunion and Rodrigues.',
        heading: 'Welcome to Peace and Afrova',
        bodyHtml: `<p style="margin:0 0 14px 0;">Dear ${esc(first || 'guest')},</p>
          <p style="margin:0 0 14px 0;">Thank you for joining us. From time to time we will send you private offers, new journeys and ideas for the Indian Ocean. We keep it rare and worth opening.</p>
          <p style="margin:0;">When you are ready to plan a trip, tell us how you like to travel and you will see an instant estimate, followed by a personal proposal from our team.</p>`,
        button: { label: 'Design my trip', url: `${SITE}/bespoke` },
        unsubscribeUrl: unsubscribeUrl(token),
      }),
    })
    if (error) console.error('WELCOME EMAIL NOT SENT:', error)
  } catch (err) { console.error('WELCOME EMAIL FAILED:', err) }
}

/** Mail clients show their own "Unsubscribe" button from these headers (one click, no page to open). */
export const listHeaders = (token: string) => ({
  'List-Unsubscribe': `<${unsubscribeUrl(token)}>, <mailto:hello@peaceandafrova.com?subject=Unsubscribe>`,
  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
})

export type Offer = { subject: string; heading: string; body: string; buttonLabel?: string | null; buttonUrl?: string | null }

/** Offer body: plain paragraphs separated by blank lines. Escaped here, so no HTML can be injected. */
export function offerHtml(o: Offer, name: string | null, token: string): string {
  const first = (name || '').trim().split(/\s+/)[0]
  const paras = o.body.split(/\n\s*\n/).map((p) => `<p style="margin:0 0 14px 0;">${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('')
  const url = o.buttonUrl && /^https:\/\/(www\.)?peaceandafrova\.com(\/|$)/.test(o.buttonUrl) ? o.buttonUrl : ''
  return emailLayout({
    preheader: o.body.replace(/\s+/g, ' ').slice(0, 110), heading: o.heading,
    bodyHtml: `<p style="margin:0 0 14px 0;">Dear ${esc(first || 'guest')},</p>${paras}`,
    button: url && o.buttonLabel ? { label: o.buttonLabel, url } : undefined,
    unsubscribeUrl: unsubscribeUrl(token),
  })
}

export async function sendTestOffer(o: Offer, to: string): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) return false
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: FROM, to: [to], subject: `[Test] ${o.subject}`.replace(/[\r\n]/g, ' '), html: offerHtml(o, 'Fitz', '0'.repeat(64)),
  })
  return !error
}

/** Sends to every subscribed address in batches of 100 (Resend's batch limit). Returns how many were accepted. */
export async function sendOfferToAll(o: Offer, createdBy: string): Promise<{ ok: boolean; recipients: number; delivered: number; error?: string }> {
  const db = supabaseAdmin()
  if (!process.env.RESEND_API_KEY) return { ok: false, recipients: 0, delivered: 0, error: 'Email is not configured' }
  const { data: subs, error: subErr } = await db.from('marketing_subscribers').select('id, email, full_name, unsubscribe_token').eq('status', 'subscribed')
  if (subErr) return { ok: false, recipients: 0, delivered: 0, error: 'Could not load subscribers' }
  const list = subs || []
  if (!list.length) return { ok: false, recipients: 0, delivered: 0, error: 'There are no subscribers yet' }
  const { data: camp, error: campErr } = await db.from('marketing_campaigns').insert({
    subject: o.subject, heading: o.heading, body: o.body, button_label: o.buttonLabel || null, button_url: o.buttonUrl || null, recipients: list.length, created_by: createdBy,
  }).select('id').single()
  if (campErr || !camp) return { ok: false, recipients: list.length, delivered: 0, error: 'Could not record the campaign' }

  const resend = new Resend(process.env.RESEND_API_KEY)
  let delivered = 0
  for (let i = 0; i < list.length; i += 100) {
    const chunk = list.slice(i, i + 100)
    const { error } = await resend.batch.send(chunk.map((s: any) => ({
      from: FROM, to: [s.email], subject: o.subject.replace(/[\r\n]/g, ' '), headers: listHeaders(s.unsubscribe_token), html: offerHtml(o, s.full_name, s.unsubscribe_token),
    })))
    if (error) { console.error('OFFER BATCH FAILED:', error); continue }
    delivered += chunk.length
    await db.from('marketing_subscribers').update({ last_emailed_at: new Date().toISOString() }).in('id', chunk.map((s: any) => s.id))
    if (i + 100 < list.length) await new Promise((r) => setTimeout(r, 400))
  }
  await db.from('marketing_campaigns').update({ status: delivered ? 'sent' : 'failed', delivered, finished_at: new Date().toISOString() }).eq('id', camp.id)
  return { ok: delivered > 0, recipients: list.length, delivered }
}

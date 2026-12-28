import * as webpush from 'web-push'
import { supabaseAdmin } from './supabase-admin'
import { guestCode } from './guest-code'

export type TripPush = { title: string; body: string; url?: string; tag?: string }

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
const PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY

/** True once both VAPID keys are set in the environment. Without them, push is simply off and nothing breaks. */
export const pushConfigured = () => !!(PUBLIC_KEY && PRIVATE_KEY)

let ready = false
function init(): boolean {
  if (ready) return true
  if (!PUBLIC_KEY || !PRIVATE_KEY) return false
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:hello@peaceandafrova.com', PUBLIC_KEY, PRIVATE_KEY)
  ready = true
  return true
}

type Sub = { id: string; endpoint: string; p256dh: string; auth: string }

async function deliver(sub: Sub, payload: TripPush): Promise<'ok' | 'gone' | 'failed'> {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload),
      { TTL: 60 * 60 * 6, urgency: 'high' }
    )
    return 'ok'
  } catch (err) {
    const code = (err as { statusCode?: number }).statusCode
    return code === 404 || code === 410 ? 'gone' : 'failed'
  }
}

/**
 * Sends one alert to every device subscribed to a booking. Never throws: a failed alert must not break the booking, the
 * flight check or the driver app. Dead subscriptions (uninstalled app, revoked permission) are removed. Returns how many arrived.
 */
export async function sendTripPush(bookingRef: string, payload: TripPush, onlyEndpoint?: string): Promise<number> {
  try {
    if (!bookingRef || !init()) return 0
    const db = supabaseAdmin()
    let q = db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('booking_ref', bookingRef)
    if (onlyEndpoint) q = q.eq('endpoint', onlyEndpoint)
    const { data } = await q
    const subs = (data || []) as Sub[]
    if (!subs.length) return 0
    // Every alert carries the booking's security code, the same one shown in emails and on the guest's pages.
    const code = guestCode(bookingRef)
    const withCode = code ? { ...payload, body: `${payload.body} Code ${code}` } : payload
    const results = await Promise.all(subs.map((s) => deliver(s, withCode)))
    const gone = subs.filter((_, i) => results[i] === 'gone').map((s) => s.id)
    const okIds = subs.filter((_, i) => results[i] === 'ok').map((s) => s.id)
    if (gone.length) await db.from('push_subscriptions').delete().in('id', gone)
    if (okIds.length) await db.from('push_subscriptions').update({ last_success_at: new Date().toISOString() }).in('id', okIds)
    return okIds.length
  } catch (err) {
    console.error('Trip push failed:', err)
    return 0
  }
}

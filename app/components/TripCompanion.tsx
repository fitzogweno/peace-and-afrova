"use client"

import { useEffect, useState } from 'react'
import { Smartphone, BellRing, CheckCircle2, WifiOff } from 'lucide-react'

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY

function keyToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/**
 * Guest-facing "Trip Companion" card: add the app to the home screen, turn on trip alerts, and see that the itinerary is saved
 * for offline use. Registers the service worker (/sw.js) while the guest is on a portal page.
 */
export default function TripCompanion({ bookingRef, savedAt, kind = 'trip' }: { bookingRef: string; savedAt?: number | null; kind?: 'trip' | 'quote' }) {
  const forQuote = kind === 'quote'
  const [canPush, setCanPush] = useState(false)
  const [subscribed, setSubscribed] = useState(false)
  const [denied, setDenied] = useState(false)
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null)
  const [standalone, setStandalone] = useState(false)
  const [ios, setIos] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const nav = navigator as Navigator & { standalone?: boolean }
    setStandalone(window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true)
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent))

    let active = true
    navigator.serviceWorker.register('/sw.js').then(async (reg) => {
      if (!active) return
      const supported = 'PushManager' in window && 'Notification' in window && !!VAPID
      setCanPush(supported)
      if (supported) {
        setDenied(Notification.permission === 'denied')
        const existing = await reg.pushManager.getSubscription()
        if (existing && Notification.permission === 'granted') {
          // The phone may hold a subscription our server never saved (an earlier failed attempt) or has since dropped.
          // Say "on" only once the server confirms it; saving again is harmless and repairs a lost device.
          const res = await post('subscribe', existing).catch(() => null)
          if (active) setSubscribed(!!res && res.ok)
        }
      }
    }).catch(() => { /* the page works without the service worker */ })

    const onPrompt = (e: Event) => { e.preventDefault(); setInstallEvent(e as InstallEvent) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => { active = false; window.removeEventListener('beforeinstallprompt', onPrompt) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function install() {
    if (!installEvent) return
    await installEvent.prompt()
    setInstallEvent(null)
  }

  async function post(action: string, subscription: PushSubscription) {
    return fetch('/api/portal/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: bookingRef, action, kind, subscription: subscription.toJSON() }),
    })
  }

  async function turnOn() {
    setBusy(true); setNote('')
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') { setDenied(permission === 'denied'); setNote('Alerts were not allowed. You can allow them in your browser settings.'); return }
      const reg = await navigator.serviceWorker.ready
      const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(VAPID!) }))
      const res = await post('subscribe', sub)
      if (!res.ok) throw new Error()
      setSubscribed(true)
      await post('test', sub)
      setNote('Alerts are on. A test alert is on its way.')
    } catch {
      setNote('Could not turn alerts on right now. Please try again.')
    } finally { setBusy(false) }
  }

  async function turnOff() {
    setBusy(true); setNote('')
    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (sub) { await post('unsubscribe', sub); await sub.unsubscribe() }
      setSubscribed(false)
      setNote('Alerts are off on this device.')
    } catch { setNote('Could not turn alerts off. Please try again.') }
    finally { setBusy(false) }
  }

  const showInstall = !standalone && (installEvent || ios)
  if (!showInstall && !canPush && !savedAt) return null

  return (
    <section className="bg-white border border-[#E5DFD3] p-5 mb-8 print:hidden" aria-label="Trip Companion">
      <div className="text-xs tracking-widest uppercase text-[#4B2A48] mb-3 font-medium flex items-center gap-2">
        <Smartphone size={14} /> Trip Companion
      </div>
      <div className="space-y-3 text-sm text-[#4A4A4A]">
        {savedAt ? (
          <p className="flex items-start gap-2"><WifiOff size={16} className="text-[#C9A961] mt-0.5 shrink-0" />
            Your itinerary is saved on this phone, so it still opens with no signal.</p>
        ) : null}

        {showInstall && (
          <div className="space-y-2">
            {installEvent ? (
              <button onClick={install} className="bg-[#4B2A48] text-white px-4 py-2 text-xs tracking-widest uppercase hover:bg-[#6B3F68] transition">
                Add to your home screen
              </button>
            ) : (
              <p>To add this to your iPhone: tap the Share button in Safari, then &quot;Add to Home Screen&quot;.</p>
            )}
            <p className="text-xs text-[#6B6B6B]">Light on data, and your saved itinerary opens with no signal.</p>
          </div>
        )}

        {canPush && (
          <div>
            {subscribed ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex items-center gap-2 text-green-700"><CheckCircle2 size={16} /> {forQuote ? 'Alerts are on for your proposal, payments due and trip changes.' : 'Trip alerts are on for flight changes and your driver.'}</span>
                <button onClick={turnOff} disabled={busy} className="underline text-xs disabled:opacity-50">Turn off</button>
              </div>
            ) : denied ? (
              <p>Alerts are blocked in your browser. Allow notifications for this site in settings to get reminders and trip updates.</p>
            ) : (
              <button onClick={turnOn} disabled={busy} className="inline-flex items-center gap-2 border border-[#4B2A48] text-[#4B2A48] px-4 py-2 text-xs tracking-widest uppercase hover:bg-[#4B2A48] hover:text-white transition disabled:opacity-50">
                <BellRing size={14} /> {busy ? 'Turning on...' : forQuote ? 'Remind me about my proposal' : 'Turn on trip alerts'}
              </button>
            )}
          </div>
        )}
        {note && <p className="text-xs text-[#4B2A48]" role="status">{note}</p>}
      </div>
    </section>
  )
}

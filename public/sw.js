/* Peace and Afrova Trip Companion service worker.
   1. Keeps the guest's itinerary pages and the site's static files so the trip still opens with no signal.
   2. Shows push alerts (flight changes, driver on the way) and opens the right page when tapped.
   It only ever touches same-origin GET requests for the guest portal pages and /_next/static files. */
const CACHE = 'pa-companion-v1'
const PAGES = ['/portal/itinerary', '/portal/hub', '/portal/quote']

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('pa-companion-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  // Built files never change under the same name, so serve them from the cache first.
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req)
        if (hit) return hit
        const res = await fetch(req)
        if (res.ok) cache.put(req, res.clone())
        return res
      })
    )
    return
  }

  // Guest pages: always try the network first so nothing is stale online; fall back to the last copy when offline.
  if (req.mode === 'navigate' && PAGES.some((p) => url.pathname === p)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)) }
          return res
        })
        .catch(() => caches.match(req).then((hit) => hit || Response.error()))
    )
  }
})

self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { /* not JSON */ }
  const title = data.title || 'Peace and Afrova'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: data.tag || 'trip',
      renotify: true,
      data: { url: data.url || '/portal/hub' },
    })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL((event.notification.data && event.notification.data.url) || '/portal/hub', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url === target && 'focus' in c) return c.focus()
      }
      return self.clients.openWindow(target)
    })
  )
})

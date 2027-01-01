// Offline shell for the installed app. Built assets are content-hashed, so a
// cache hit by URL is always safe. Chat history (thread list + a thread's
// messages) is cached with a network-first strategy so it stays fresh online
// but remains readable when the connection drops. Other API/auth routes stay
// network-only: a cached 401 or a stale plan would be worse than an honest
// failure.
const SHELL_CACHE = 'manzil-shell-v173'
const DATA_CACHE = 'manzil-data-v3'
const SHELL = ['/', '/manifest.webmanifest', '/favicon.svg', '/icon.svg']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      // Bypass the browser HTTP cache so a new shell is never filled with old HTML.
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== DATA_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

function isThreadRoute(pathname) {
  return pathname === '/api/threads' || /^\/api\/threads\/[^/]+$/.test(pathname)
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/auth/')) return

  // Chat history: network-first, fall back to cache when offline.
  if (isThreadRoute(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(DATA_CACHE).then((cache) => cache.put(request, copy))
          }
          return response
        })
        .catch(() => caches.match(request).then((hit) => hit ?? Response.error())),
    )
    return
  }

  // Other API routes stay network-only.
  if (url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((response) => {
          const copy = response.clone()
          caches.open(SHELL_CACHE).then((cache) => cache.put('/', copy))
          return response
        })
        .catch(() => caches.match('/').then((hit) => hit ?? Response.error())),
    )
    return
  }

  event.respondWith(
    caches.match(request).then(
      (hit) =>
        hit ??
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy))
          }
          return response
        }),
    ),
  )
})
// Push notifications: show when a push message arrives.
self.addEventListener('push', (event) => {
  let data = { title: 'Manzil', body: 'Your daily check-in is waiting.' }
  try {
    if (event.data) data = event.data.json()
  } catch {
    if (event.data) data.body = event.data.text()
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Manzil', {
      body: data.body || '',
      icon: '/icon.svg',
      badge: '/icon.svg',
      tag: data.tag || 'manzil-checkin',
      data: { url: data.url || '/', extendUrl: data.extendUrl || '', keepUrl: data.keepUrl || '' },
      ...(Array.isArray(data.actions) && data.actions.length ? { actions: data.actions } : {}),
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const data = event.notification.data || {}
  const url = event.action === 'extend' && data.extendUrl ? data.extendUrl : event.action === 'keep' && data.keepUrl ? data.keepUrl : data.url || '/'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.focus()
          client.navigate(url)
          return
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url)
    }),
  )
})

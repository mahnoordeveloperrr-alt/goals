// Browser notification helpers. Local notifications (shown while the app or its
// service worker is alive) need no server. True push (app closed) uses the
// VAPID endpoints below to store a subscription; sending still needs the
// private key set as a secret.

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window
}

export function notificationPermission(): NotificationPermission {
  if (!notificationsSupported()) return 'denied'
  return Notification.permission
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!notificationsSupported()) return 'denied'
  if (Notification.permission === 'granted') return 'granted'
  if (Notification.permission === 'denied') return 'denied'
  return Notification.requestPermission()
}

export type LocalNotificationOptions = {
  url?: string
  extendUrl?: string
  keepUrl?: string
  actions?: { action: string; title: string }[]
}

export function showLocalNotification(title: string, body: string, tag = 'manzil', options: LocalNotificationOptions = {}): void {
  if (!notificationsSupported() || Notification.permission !== 'granted') return
  const data = { url: options.url ?? '/', extendUrl: options.extendUrl ?? '', keepUrl: options.keepUrl ?? '' }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready
      .then((reg) =>
        reg.showNotification(title, {
          body,
          icon: '/icon.svg',
          badge: '/icon.svg',
          tag,
          data,
          ...(options.actions?.length ? { actions: options.actions } : {}),
        } as NotificationOptions),
      )
      .catch(() => {
        try { new Notification(title, { body, icon: '/icon.svg', tag, data } as NotificationOptions) } catch { /* ignore */ }
      })
  } else {
    try { new Notification(title, { body, icon: '/icon.svg', tag, data } as NotificationOptions) } catch { /* ignore */ }
  }
}

// Schedule a local reminder for the daily check-in. Uses setTimeout so it only
// fires while the app/PWA is alive. For true background push, enable server
// push via the subscription endpoints.
export function scheduleCheckinReminder(due: boolean, alreadyShown: boolean): void {
  if (!due || alreadyShown) return
  if (!notificationsSupported() || Notification.permission !== 'granted') return
  showLocalNotification('Manzil — daily check-in', "Today's plan is waiting. Open the app to review.", 'manzil-checkin')
}

// Remind about tasks due today (or overdue). Fires once per session.
let tasksReminded = false
export function scheduleTaskReminders(tasks: { title: string; dueDate?: string | null; status?: string }[]): void {
  if (tasksReminded) return
  if (!notificationsSupported() || Notification.permission !== 'granted') return
  const open = tasks.filter((t) => t.status !== 'done')
  if (open.length === 0) return
  tasksReminded = true
  const overdue = open.filter((t) => t.dueDate && t.dueDate < new Date().toISOString().slice(0, 10))
  const dueToday = open.filter((t) => t.dueDate === new Date().toISOString().slice(0, 10))
  if (overdue.length > 0) {
    showLocalNotification('Manzil — overdue tasks', `${overdue.length} task${overdue.length === 1 ? '' : 's'} slipped. Pick one and clear it today.`, 'manzil-overdue')
  } else if (dueToday.length > 0) {
    showLocalNotification('Manzil — today', `${dueToday.length} task${dueToday.length === 1 ? '' : 's'} due today. One small step is enough.`, 'manzil-today')
  }
}

// Remind about habits not yet ticked today.
let habitsReminded = false
export function scheduleHabitReminders(habits: { title: string; doneToday?: boolean }[]): void {
  if (habitsReminded) return
  if (!notificationsSupported() || Notification.permission !== 'granted') return
  const pending = habits.filter((h) => !h.doneToday)
  if (pending.length === 0) return
  habitsReminded = true
  showLocalNotification('Manzil — habits', `${pending.length} habit${pending.length === 1 ? '' : 's'} still to tick today. One tick keeps the streak alive.`, 'manzil-habits')
}

export function resetReminderFlags(): void {
  tasksReminded = false
  habitsReminded = false
}

// --- Push subscription (background) ---

export async function getVapidPublicKey(): Promise<string | null> {
  try {
    const res = await fetch('/api/push/vapid-key', { credentials: 'same-origin' })
    if (!res.ok) return null
    const data = (await res.json()) as { publicKey?: string }
    return data.publicKey ?? null
  } catch {
    return null
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

export async function subscribePush(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null
  const publicKey = await getVapidPublicKey()
  if (!publicKey) return null
  try {
    const reg = await navigator.serviceWorker.ready
    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey).buffer as ArrayBuffer,
      })
    }
    // Persist on the server.
    await fetch('/api/push/subscribe', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ endpoint: sub.endpoint, keys: { p256dh: arrayBufferToBase64(sub.getKey('p256dh')), auth: arrayBufferToBase64(sub.getKey('auth')) } }),
    })
    return sub
  } catch {
    return null
  }
}

export async function unsubscribePush(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    if (sub) {
      await fetch('/api/push/unsubscribe', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      }).catch(() => undefined)
      await sub.unsubscribe()
    }
  } catch {
    /* ignore */
  }
}

export async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null
  try {
    const reg = await navigator.serviceWorker.ready
    return await reg.pushManager.getSubscription()
  } catch {
    return null
  }
}

function arrayBufferToBase64(buf: ArrayBuffer | null): string {
  if (!buf) return ''
  const bytes = new Uint8Array(buf)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}
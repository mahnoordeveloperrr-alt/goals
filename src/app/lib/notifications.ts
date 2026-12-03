// Browser notification helpers. Local notifications (shown while the app or its
// service worker is alive) need no server. True push (app closed) requires a
// VAPID key pair and a push service; subscription storage is handled by the
// backend endpoints below.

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

export function showLocalNotification(title: string, body: string, tag = 'manzil'): void {
  if (!notificationsSupported() || Notification.permission !== 'granted') return
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready
      .then((reg) => reg.showNotification(title, { body, icon: '/icon.svg', badge: '/icon.svg', tag }))
      .catch(() => {
        try { new Notification(title, { body, icon: '/icon.svg', tag }) } catch { /* ignore */ }
      })
  } else {
    try { new Notification(title, { body, icon: '/icon.svg', tag }) } catch { /* ignore */ }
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

export async function subscribePush(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null
  try {
    const reg = await navigator.serviceWorker.ready
    const existing = await reg.pushManager.getSubscription()
    if (existing) return existing
    // VAPID public key would come from the server; without it we cannot subscribe.
    // Return null so the caller can show setup instructions.
    return null
  } catch {
    return null
  }
}
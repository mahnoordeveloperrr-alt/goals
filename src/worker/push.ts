// Web Push sender: VAPID (ES256) auth plus RFC 8291 aes128gcm payload
// encryption, using only WebCrypto so it runs inside the Worker. If the VAPID
// keys are not configured, every call reports configured: false and sends
// nothing.

import type { Env } from './env'

type Bytes = Uint8Array<ArrayBuffer>

const encoder = new TextEncoder()

function b64urlToBytes(value: string): Bytes {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob(padded)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i)
  return out
}

function bytesToB64url(bytes: Bytes): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]!)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function concat(...chunks: Bytes[]): Bytes {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

async function hmacSha256(keyBytes: Bytes, data: Bytes): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, data))
}

async function hkdfExtract(salt: Bytes, ikm: Bytes): Promise<Bytes> {
  return hmacSha256(salt.length ? salt : new Uint8Array(32), ikm)
}

async function hkdfExpand(prk: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const blocks: Bytes[] = []
  let previous: Bytes = new Uint8Array(0)
  let counter = 1
  let total = 0
  while (total < length && counter <= 255) {
    previous = await hmacSha256(prk, concat(previous, info, new Uint8Array([counter])))
    blocks.push(previous)
    total += previous.length
    counter += 1
  }
  return concat(...blocks).slice(0, length)
}

function derToRaw(signature: Bytes): Bytes {
  const raw = new Uint8Array(64)
  if (signature[0] !== 0x30) return raw
  let offset = 2
  if (signature[1]! & 0x80) offset += signature[1]! & 0x7f
  for (let part = 0; part < 2; part += 1) {
    if (signature[offset] !== 0x02) return raw
    const length = signature[offset + 1] ?? 0
    const start = offset + 2
    const bytes = signature.slice(start, start + length)
    const target = raw.subarray(part * 32, part * 32 + 32)
    target.set(bytes.length > 32 ? bytes.slice(bytes.length - 32) : bytes, bytes.length > 32 ? 0 : 32 - bytes.length)
    offset = start + length
  }
  return raw
}

export function pushConfigured(env: Env): boolean {
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY)
}

async function vapidHeaders(env: Env, endpoint: string): Promise<Record<string, string>> {
  const publicBytes = b64urlToBytes(env.VAPID_PUBLIC_KEY!)
  const privateBytes = b64urlToBytes(env.VAPID_PRIVATE_KEY!)
  const url = new URL(endpoint)
  const header = bytesToB64url(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const payload = bytesToB64url(
    encoder.encode(
      JSON.stringify({
        aud: `${url.protocol}//${url.host}`,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: env.VAPID_SUBJECT || 'mailto:manzil@example.com',
      }),
    ),
  )
  const unsigned = `${header}.${payload}`
  const key = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x: bytesToB64url(publicBytes.slice(1, 33)),
      y: bytesToB64url(publicBytes.slice(33, 65)),
      d: bytesToB64url(privateBytes),
      ext: false,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(unsigned)))
  // WebCrypto returns the 64-byte raw r||s signature (IEEE P1363). Keep DER support just in case.
  const rawSignature = signature.length === 64 ? signature : derToRaw(signature)
  const jwt = `${unsigned}.${bytesToB64url(rawSignature)}`
  return {
    Authorization: `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`,
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: '86400',
    Urgency: 'normal',
  }
}

async function encryptPayload(keys: { p256dh: string; auth: string }, payload: string): Promise<Bytes> {
  const uaPublic = b64urlToBytes(keys.p256dh)
  const authSecret = b64urlToBytes(keys.auth)
  const ephemeral = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ephemeral.publicKey))
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, ephemeral.privateKey, 256))
  const prkKey = await hkdfExtract(authSecret, shared)
  const info = concat(encoder.encode('WebPush: info\0'), uaPublic, asPublic)
  const ikm = await hkdfExpand(prkKey, info, 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const prk = await hkdfExtract(salt, ikm)
  const cek = await hkdfExpand(prk, encoder.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdfExpand(prk, encoder.encode('Content-Encoding: nonce\0'), 12)
  const plaintext = concat(encoder.encode(payload), new Uint8Array([2]))
  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, plaintext))
  const recordSize = new Uint8Array(4)
  new DataView(recordSize.buffer).setUint32(0, 4096)
  return concat(salt, recordSize, new Uint8Array([asPublic.length]), asPublic, cipher)
}

export interface PushMessage {
  title: string
  body: string
  url?: string
  extendUrl?: string
  keepUrl?: string
  tag?: string
  actions?: { action: string; title: string }[]
}

export interface PushResult {
  configured: boolean
  sent: number
  failed: number
  removed: number
}

export async function sendPushToOwner(env: Env, db: D1Database, owner: string, message: PushMessage): Promise<PushResult> {
  if (!pushConfigured(env)) return { configured: false, sent: 0, failed: 0, removed: 0 }
  const rows = await db.prepare(`SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE owner_sub = ?`).bind(owner).all()
  const subscriptions = rows.results as { id: string; endpoint: string; p256dh: string; auth: string }[]
  let sent = 0
  let failed = 0
  let removed = 0
  const payload = JSON.stringify({
    title: message.title,
    body: message.body,
    url: message.url ?? '/',
    extendUrl: message.extendUrl ?? '',
    keepUrl: message.keepUrl ?? '',
    tag: message.tag ?? 'manzil',
    actions: message.actions ?? [],
  })
  for (const subscription of subscriptions) {
    try {
      if (!subscription.p256dh || !subscription.auth) {
        failed += 1
        continue
      }
      const headers = await vapidHeaders(env, subscription.endpoint)
      const body = await encryptPayload({ p256dh: subscription.p256dh, auth: subscription.auth }, payload)
      const response = await fetch(subscription.endpoint, {
        method: 'POST',
        headers,
        body: body as unknown as BodyInit,
        signal: AbortSignal.timeout(8_000),
      })
      if (response.status === 404 || response.status === 410) {
        await db.prepare(`DELETE FROM push_subscriptions WHERE id = ?`).bind(subscription.id).run()
        removed += 1
      } else if (response.ok) {
        sent += 1
      } else {
        console.warn('Push failed', response.status)
        failed += 1
      }
    } catch (error) {
      console.warn('Push error', error instanceof Error ? error.message : String(error))
      failed += 1
    }
  }
  return { configured: true, sent, failed, removed }
}

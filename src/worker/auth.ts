import { isSameOriginRequest } from '@freebuff/auth'
import type { FreebuffUser } from '@freebuff/auth'
import type { Context, MiddlewareHandler } from 'hono'

import type { AppContext, Env } from './env'

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

// Shared identity used for everyone now that login is removed.
export const DEV_USER: FreebuffUser = {
  sub: 'dev-user',
  name: 'Alex Morgan',
  email: 'alex@example.com',
  email_verified: true,
}

export function isLoopback(request: Request): boolean {
  return LOOPBACK.has(new URL(request.url).hostname)
}

export function authMode(_env: Env, _request: Request): 'freebuff' | 'development' | 'off' {
  return 'development'
}

/** One auth instance per isolate; recreated only if the config changes. */
export function getAuth(_env: Env): null {
  return null
}

export async function currentUser(_env: Env, _request: Request): Promise<FreebuffUser> {
  return DEV_USER
}

export function appOrigin(env: Env, request: Request): string | null {
  return env.APP_ORIGIN || (authMode(env, request) === 'development' ? new URL(request.url).origin : null)
}

/** Requires a signed-in user and, for mutations, a same-origin request. */
export const requireUser: MiddlewareHandler<AppContext> = async (c, next) => {
  c.header('Cache-Control', 'private, no-store')
  const request = c.req.raw
  const origin = appOrigin(c.env, request)
  if (request.method !== 'GET' && request.method !== 'HEAD' && origin && !isSameOriginRequest(request, origin)) {
    return c.json({ error: 'Cross-origin request refused.' }, 403)
  }
  const user = await currentUser(c.env, request)
  c.set('user', user)
  await next()
}

export function privateJson<T>(c: Context<AppContext>, body: T, status = 200) {
  c.header('Cache-Control', 'private, no-store')
  return c.json(body as never, status as never)
}

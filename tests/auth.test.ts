import { expect, test } from 'bun:test'
import { Hono } from 'hono'
import {
  appOrigin,
  authMode,
  currentUser,
  getAuth,
  requireUser,
} from '../src/worker/auth'
import type { AppContext, Env } from '../src/worker/env'

test('auth is disabled and everyone uses the shared development identity', async () => {
  const request = new Request('http://localhost:5173/')
  expect(authMode({}, request)).toBe('development')
  expect(await currentUser({}, request)).toMatchObject({ sub: 'dev-user' })
  expect(authMode({}, new Request('https://app.example.test/'))).toBe('development')
  expect(await currentUser({ APP_ORIGIN: 'https://app.example.test' }, request)).toMatchObject({ sub: 'dev-user' })
  expect(getAuth({ FREEBUFF_CLIENT_ID: 'test-client', APP_ORIGIN: 'https://app.example.test' })).toBeNull()
})

test('private routes still refuse foreign-origin mutations', async () => {
  const app = new Hono<AppContext>()
  app.use('*', requireUser)
  app.all('*', (c) => c.json({ user: c.get('user').sub }))
  const own = await app.request(
    'http://localhost:5173/private',
    { method: 'POST', headers: { Origin: 'http://localhost:5173' } },
    {} as Env,
  )
  expect(own.status).toBe(200)
  expect(await own.json()).toEqual({ user: 'dev-user' })
  for (const origin of ['https://foreign.example', '']) {
    const response = await app.request(
      'http://localhost:5173/private',
      { method: 'POST', headers: { Origin: origin } },
      {} as Env,
    )
    expect(response.status).toBe(403)
  }
})

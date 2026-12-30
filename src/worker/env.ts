import type { FreebuffUser } from '@freebuff/auth'

export interface Env {
  ASSETS: Fetcher
  // Attached by Freebuff Sites once provisioned (sites_add_storage). Optional so
  // the app can explain what is missing instead of crashing.
  DB?: D1Database
  // The AI key for whichever provider is in use. Locally from `.env`; on Sites
  // from Sites → Secrets. Read in ai.ts and nowhere else; never sent to the
  // browser. OPENAI_API_KEY is the Freebuff key (or the OpenAI key when
  // AI_PROVIDER=openai), GROQ_API_KEY the Groq key.
  OPENAI_API_KEY?: string
  GROQ_API_KEY?: string
  // 'freebuff' | 'groq' | 'openai'. Optional: inferred from the key that is
  // present, and from OPENAI_BASE_URL when that points at Groq or OpenAI.
  AI_PROVIDER?: string
  // Optional overrides of the API origin; default to the provider's own.
  OPENAI_BASE_URL?: string
  GROQ_BASE_URL?: string
  // Optional per-agent model overrides. Must be an id the provider serves.
  AGENT_INTERPRETER_MODEL?: string
  AGENT_STRATEGIST_MODEL?: string
  // Injected on deploy once Sign in with Freebuff is enabled (sites_enable_auth).
  FREEBUFF_CLIENT_ID?: string
  FREEBUFF_ISSUER?: string
  APP_ORIGIN?: string
  // Web Push keys: VAPID_PUBLIC_KEY is the 65-byte public point, VAPID_PRIVATE_KEY
  // the 32-byte private key (both base64url). VAPID_SUBJECT is a mailto: or URL.
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
  VAPID_SUBJECT?: string
  // Shared secret for the scheduled tick endpoint (/api/cron/tick).
  CRON_SECRET?: string
}

export type Variables = {
  user: FreebuffUser
  db: D1Database
}

export type AppContext = { Bindings: Env; Variables: Variables }

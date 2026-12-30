// The AI client for the two agents. Freebuff and Groq both speak the same
// OpenAI-style chat completions protocol, so this is one thin layer plus a
// provider switch: one request per reply, streamed when the model supports it,
// with the provider's errors turned into messages the app can show.
// The key is read from env here and nowhere else.

import { MAX_OUTPUT_TOKENS, PROVIDERS, isProviderModel, type ModelId, type ProviderId } from '../shared/config'
import type { Env } from './env'

export type ChatContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string | ChatContentPart[] }
/** gpt-oss thinks before answering; how much is a per-call budget decision. */
export type Effort = 'low' | 'medium' | 'high'

export class AiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 502,
  ) {
    super(message)
  }
}

/**
 * Which provider this deployment talks to. An explicit AI_PROVIDER wins, then a
 * Groq base URL, then whichever key exists (Freebuff first, so adding a Groq key
 * to an existing Freebuff setup changes nothing).
 */
export function providerFor(env: Env): ProviderId {
  if (env.AI_PROVIDER === 'groq' || env.AI_PROVIDER === 'freebuff' || env.AI_PROVIDER === 'openai') return env.AI_PROVIDER
  if (/api\.openai\.com/i.test(env.OPENAI_BASE_URL ?? '')) return 'openai'
  if (/groq\.com/i.test(env.OPENAI_BASE_URL ?? '')) return 'groq'
  if (env.OPENAI_API_KEY) return 'freebuff'
  if (env.GROQ_API_KEY) return 'groq'
  return 'freebuff'
}

function apiKey(env: Env): string | undefined {
  // A Groq key stored as OPENAI_API_KEY with AI_PROVIDER=groq is allowed so the
  // variable name a host already has does not need to change.
  return providerFor(env) === 'groq' ? (env.GROQ_API_KEY ?? env.OPENAI_API_KEY) : env.OPENAI_API_KEY
}

const apiBase = (env: Env): string => {
  const id = providerFor(env)
  const override = id === 'groq' ? (env.GROQ_BASE_URL ?? env.OPENAI_BASE_URL) : env.OPENAI_BASE_URL
  return (override || PROVIDERS[id].url).replace(/\/$/, '')
}

export const aiConfigured = (env: Env) => Boolean(apiKey(env))

function headers(env: Env): HeadersInit {
  const key = apiKey(env)
  if (!key) throw new AiError('not_configured', `No ${PROVIDERS[providerFor(env)].label} API key is configured.`, 503)
  return { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json' }
}

/**
 * The model for one agent role. An env override must be served by the current
 * provider; a typo silently falls back to that provider's default rather than to
 * a model that would spend more than the owner expects.
 */
export function modelFor(env: Env, role: 'interpreter' | 'strategist'): ModelId {
  const provider = providerFor(env)
  const override = role === 'interpreter' ? env.AGENT_INTERPRETER_MODEL : env.AGENT_STRATEGIST_MODEL
  if (isProviderModel(provider, override)) return override
  return PROVIDERS[provider][role]
}

/** The provider's cheap model, for a call the configured model cannot serve. */
export const fallbackModel = (env: Env, model: ModelId): ModelId => {
  const fallback = PROVIDERS[providerFor(env)].fallback
  return model === fallback ? model : fallback
}

// What the provider offers, cached per isolate. Only ids on the active
// provider's list are kept; both catalogues list far more than the app will use.
// A failed fetch yields null and the app carries on assuming every configured
// model exists and none streams, which always works.
type Capabilities = { streaming: boolean }
const MODELS_TTL = 10 * 60_000
let cache: { provider: ProviderId; at: number; models: Map<string, Capabilities> } | undefined
const inflight = new Map<ProviderId, Promise<Map<string, Capabilities> | null>>()

export async function availableModels(env: Env): Promise<Map<string, Capabilities> | null> {
  const provider = providerFor(env)
  if (cache && cache.provider === provider && Date.now() - cache.at < MODELS_TTL) return cache.models
  const running = inflight.get(provider)
  if (running) return running

  const task = (async () => {
    try {
      const key = apiKey(env)
      const response = await fetch(`${apiBase(env)}/models`, {
        headers: key ? { authorization: `Bearer ${key}` } : {},
        signal: AbortSignal.timeout(8_000),
      })
      if (!response.ok) return null
      const body = (await response.json()) as { data?: { id: string; capabilities?: { streaming?: boolean } }[] }
      const models = new Map<string, Capabilities>()
      for (const model of body.data ?? []) {
        if (!isProviderModel(provider, model.id)) continue
        // Groq's list carries no capabilities object, but every chat model there
        // streams; OpenAI's list does not carry one either, and its chat models
        // stream too, so presence in the catalogue is the whole answer.
        models.set(model.id, { streaming: provider === 'groq' || provider === 'openai' ? true : Boolean(model.capabilities?.streaming) })
      }
      cache = { provider, at: Date.now(), models }
      return models
    } catch {
      return null
    } finally {
      inflight.delete(provider)
    }
  })()
  inflight.set(provider, task)
  return task
}

/** Turns a provider failure into something safe to show. Never includes the key. */
async function failure(response: Response, env: Env): Promise<AiError> {
  const { label, keyName } = PROVIDERS[providerFor(env)]
  let code = ''
  let detail = ''
  try {
    const body = (await response.json()) as { error?: { code?: string; message?: string } }
    code = body.error?.code ?? ''
    detail = (body.error?.message ?? '').slice(0, 160)
  } catch {
    /* not JSON */
  }
  const status = response.status
  if (status === 401) return new AiError('invalid_key', `The ${label} API key is not valid. Update ${keyName} and try again.`, 503)
  if (status === 402) return new AiError('no_credits', `${label} says the key is out of credits. Top it up, then try again.`, 503)
  if (status === 403 && code === 'model_not_allowed') return new AiError('model_not_allowed', `The ${label} key is not allowed to use this model.`, 503)
  if (status === 403) return new AiError('key_disabled', `The ${label} key is paused, disabled, or blocked in this region.`, 503)
  if (status === 404) return new AiError('model_unavailable', `This model is not available on ${label} right now. Try another.`, 503)
  if (status === 413) return new AiError('too_large', 'The request is too large for this model.', 400)
  if (status === 429) {
    if (code === 'insufficient_quota' || code === 'credit_balance_exhausted' || /credits|quota/i.test(detail))
      return new AiError('no_credits', `${label} says the key is out of credits. Top it up, then try again.`, 503)
    return new AiError('busy', `${label} allows only so many tokens a minute on this key and the turn needed more. Nothing was saved — wait about a minute, then send it again.`, 429)
  }
  if (status === 400) return new AiError('refused', detail ? `The request was refused: ${detail}` : 'The request was refused.', 400)
  return new AiError('unavailable', 'The model is unavailable right now. Try again shortly.', 503)
}

/**
 * How long to wait after a 429. Groq's limits are per minute, so the honest
 * answer is usually in `retry-after` or `x-ratelimit-reset-tokens` ("1.2s").
 */
function retryDelay(response: Response, attempt: number): number {
  // Groq's per-minute window can need 30 to 60 seconds to refill. Capping the
  // wait short made the old retries land inside the same dead minute and lose
  // the turn anyway.
  const cap = THROTTLE_CAP
  const header = response.headers.get('retry-after')
  if (header) {
    const seconds = Number(header)
    if (Number.isFinite(seconds)) return Math.min(Math.max(seconds * 1_000, 500), cap)
    const date = Date.parse(header)
    if (!Number.isNaN(date)) return Math.min(Math.max(date - Date.now(), 500), cap)
  }
  const reset = response.headers.get('x-ratelimit-reset-tokens')?.match(/^([\d.]+)s$/)
  if (reset) return Math.min(Math.max(Number(reset[1]) * 1_000, 500), cap)
  return [2_000, 15_000, 30_000][Math.min(attempt, 2)]!
}

const THROTTLE_CAP = 60_000
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Per-model "do not call before" time. Groq's limit is per model and the wait
 * can run to a minute, so once a call is refused every later call to the same
 * model — the explain step, the next turn, another request in this isolate —
 * waits instead of walking into the same wall.
 */
const throttledUntil = new Map<string, number>()

async function waitForSlot(model: string): Promise<void> {
  const wait = (throttledUntil.get(model) ?? 0) - Date.now()
  if (wait <= 0) {
    throttledUntil.delete(model)
    return
  }
  await sleep(Math.min(wait, THROTTLE_CAP))
}

/**
 * A provider refuses a prompt above the key's tokens-a-minute budget with HTTP
 * 413 (Groq free keys allow about 8,000 tokens a minute). One token is about
 * four characters, so a long workspace context plus history can cross it.
 * These helpers keep a prompt inside a character budget: system rules are never
 * touched and the oldest messages shrink first, so the newest message keeps
 * its text.
 */
export const PROMPT_CHAR_BUDGET = 24_000
const TIGHT_PROMPT_CHAR_BUDGET = 9_000

function messageSize(message: ChatMessage): number {
  return typeof message.content === 'string' ? message.content.length : JSON.stringify(message.content).length
}

function middleCut(text: string, max: number): string {
  if (text.length <= max) return text
  const marker = '\n[... cut to fit the model ...]\n'
  const room = Math.max(0, max - marker.length)
  const head = Math.floor(room * 0.4)
  return `${text.slice(0, head)}${marker}${text.slice(text.length - (room - head))}`
}

export function fitMessages(messages: ChatMessage[], maxChars: number): ChatMessage[] {
  let excess = messages.reduce((sum, message) => sum + messageSize(message), 0) - maxChars
  if (excess <= 0) return messages
  const out = messages.map((message) => ({ ...message }))
  // Shrink the longest non-system text first, in steps down to 200 characters.
  for (const floor of [1_500, 600, 200]) {
    for (const message of out) {
      if (excess <= 0) break
      if (message.role === 'system' || typeof message.content !== 'string' || message.content.length <= floor) continue
      const cut = Math.min(excess, message.content.length - floor)
      message.content = middleCut(message.content, message.content.length - cut)
      excess -= cut
    }
    if (excess <= 0) break
  }
  return out
}

/**
 * One reply, as text pieces. Streams token by token when the model supports
 * streaming, otherwise yields the whole reply once. `signal` aborts the
 * upstream request; the client's own deadline is 240 seconds. A 429 is waited
 * out (twice) instead of being handed to the person: a turn spends three calls,
 * so one busy minute would otherwise lose the whole turn. A 413 is retried once
 * with a smaller prompt and a smaller output budget.
 */
export async function* complete(
  env: Env,
  input: { model: ModelId; messages: ChatMessage[]; signal?: AbortSignal; maxTokens?: number; effort?: Effort; temperature?: number },
): AsyncGenerator<string> {
  const provider = providerFor(env)
  const capabilities = await availableModels(env)
  const stream = capabilities?.get(input.model)?.streaming ?? false
  const timeout = AbortSignal.timeout(240_000)
  const signal = input.signal ? AbortSignal.any([input.signal, timeout]) : timeout

  let messages = fitMessages(input.messages, PROMPT_CHAR_BUDGET)
  let maxTokens = input.maxTokens ?? MAX_OUTPUT_TOKENS
  let tightened = false
  const buildBody = (): Record<string, unknown> => {
    const body: Record<string, unknown> = { model: input.model, messages, max_tokens: maxTokens, stream }
    if (input.temperature !== undefined) body.temperature = input.temperature
    // gpt-oss reasoning tokens count against max_tokens, so a small budget with
    // the default effort can end with no answer at all. The agents set it.
    if (provider === 'groq' && input.model.startsWith('openai/gpt-oss') && input.effort) body.reasoning_effort = input.effort
    return body
  }

  let response!: Response
  for (let attempt = 0; ; attempt += 1) {
    await waitForSlot(input.model)
    if (input.signal?.aborted) return
    try {
      response = await fetch(`${apiBase(env)}/chat/completions`, {
        method: 'POST',
        headers: headers(env),
        body: JSON.stringify(buildBody()),
        signal,
      })
    } catch {
      if (input.signal?.aborted) return
      if (timeout.aborted) throw new AiError('timeout', 'The model took too long to answer.', 504)
      throw new AiError('network', `Could not reach the ${PROVIDERS[provider].label} API.`, 503)
    }
    if (response.status === 413 && !tightened) {
      void response.body?.cancel().catch(() => {})
      tightened = true
      messages = fitMessages(input.messages, TIGHT_PROMPT_CHAR_BUDGET)
      maxTokens = Math.min(maxTokens, 1_500)
      console.warn(`${PROVIDERS[provider].label} said the prompt is too large for ${input.model}; retrying with a smaller prompt.`)
      continue
    }
    if (response.status !== 429) break
    const wait = retryDelay(response, attempt)
    throttledUntil.set(input.model, Date.now() + wait)
    if (attempt >= 3) break
    console.warn(`${PROVIDERS[provider].label} rate-limited ${input.model}; retrying in ${wait}ms (attempt ${attempt + 2} of 4).`)
    await sleep(wait)
    if (input.signal?.aborted) return
  }
  if (!response.ok) throw await failure(response, env)

  if (!stream) {
    const body = (await response.json()) as { choices?: { message?: { content?: string | null } }[] }
    const text = body.choices?.[0]?.message?.content
    if (typeof text !== 'string') throw new AiError('malformed', 'The model returned an empty reply.', 502)
    yield text
    return
  }

  yield* readSse(response, { client: input.signal, timeout })
}

/** One whole answer as text, for the agents' structured calls. */
export async function generateText(
  env: Env,
  input: { model: ModelId; messages: ChatMessage[]; maxTokens?: number; effort?: Effort; temperature?: number; signal?: AbortSignal },
): Promise<string> {
  let text = ''
  for await (const piece of complete(env, input)) text += piece
  return text
}

/** Describe an image (or video frame) for the agents, using a vision-capable model when available. Returns '' if no vision model is usable. */
export async function describeImage(env: Env, dataUrl: string, hint?: string): Promise<string> {
  const provider = providerFor(env)
  // Groq shut down meta-llama/llama-4-scout-17b-16e-instruct on 2026-07-17.
  // Qwen 3.8 27B is its current multimodal (image + text) model. OpenAI's
  // gpt-4o-mini also reads images.
  const model = provider === 'openai' ? 'gpt-4o-mini' : 'qwen/qwen3.8-27b'
  if ((provider !== 'groq' && provider !== 'openai') || !isProviderModel(provider, model)) return ''
  try {
    const text = await generateText(env, {
      model,
      messages: [
        { role: 'system', content: 'You describe images for a goal-planning assistant. Extract any goals, tasks, deadlines, numbers, or plans visible. Reply in the same language as any text in the image. Be concise.' },
        { role: 'user', content: [{ type: 'text', text: hint ?? 'Describe this image and any goals, tasks, or deadlines visible.' }, { type: 'image_url', image_url: { url: dataUrl } }] },
      ],
      maxTokens: 600,
    })
    return text.trim()
  } catch (error) {
    // Never fail the whole turn over image analysis, but keep the reason in the logs.
    console.warn('Image analysis failed:', error instanceof AiError ? `${error.code}: ${error.message}` : error)
    return ''
  }
}

/** Reads an OpenAI-style SSE body, yielding each delta's text. */
async function* readSse(response: Response, signals: { client?: AbortSignal; timeout: AbortSignal }): AsyncGenerator<string> {
  if (!response.body) throw new AiError('malformed', 'The model returned no reply.', 502)
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += value
      let end: number
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const event = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        const data = event
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trim())
          .join('\n')
        if (!data || data === '[DONE]') continue
        let chunk: { choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[]; error?: { message?: string } }
        try {
          chunk = JSON.parse(data)
        } catch {
          throw new AiError('malformed', 'The reply was interrupted.', 502)
        }
        if (chunk.error) throw new AiError('unavailable', 'The model stopped unexpectedly.', 502)
        const choice = chunk.choices?.[0]
        // A cut-off reply is not a bad reply: say so, instead of letting the
        // parser call half an object "unreadable".
        if (choice?.finish_reason === 'length') {
          throw new AiError('truncated', 'The model ran out of room before it finished. Try a narrower goal.', 502)
        }
        const text = choice?.delta?.content
        if (text) yield text
      }
    }
  } catch (error) {
    if (error instanceof AiError) throw error
    // The client went away; the caller keeps what arrived.
    if (signals.client?.aborted) return
    if (signals.timeout.aborted) throw new AiError('timeout', 'The model took too long to answer.', 504)
    throw new AiError('interrupted', 'The reply was interrupted.', 502)
  } finally {
    reader.releaseLock()
  }
}

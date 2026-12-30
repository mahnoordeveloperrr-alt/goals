// Product configuration shared by the Worker and the app.

export const BRAND = 'Manzil'
export const TAGLINE = 'Two minds between you and the goal you actually mean.'
export const DESCRIPTION =
  'Manzil pairs an Interpreter that understands what you mean with a Strategist that turns it into a dated, measurable plan. Nothing changes until you approve it.'

/**
 * The wall clock the workspace runs on. "Today", due dates and the daily turn
 * limit all use this timezone, so the Worker and the browser never disagree
 * about which day it is. Change this one line if you live somewhere else.
 */
export const TIMEZONE = 'Asia/Karachi'

/** Agent 1: talks to the person. */
export const INTERPRETER = { name: 'Interpreter', role: 'Understands you', agent: 1 } as const
/** Agent 2: never talks to the person, only to the Interpreter. */
export const STRATEGIST = { name: 'Strategist', role: 'Builds the plan', agent: 2 } as const

/**
 * Curated ids from the live Freebuff catalogue (GET /api/v1/paid/models), which
 * is also where capabilities such as streaming are read from. The Worker
 * refuses any id outside a provider's list, so these double as spending
 * allowlists. Add one here before naming it in AGENT_INTERPRETER_MODEL.
 */
export const MODELS = [
  { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', description: 'Fast and cheap; streams. The Interpreter default.' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', description: 'Cheap, follows instructions closely' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', description: 'Careful reasoning. The Strategist default.' },
  { id: 'gpt-6.1-sol', name: 'GPT-6.1 Sol', description: 'Broad knowledge for open-ended goals' },
  { id: 'gemini-4-argon', name: 'Gemini 4 Argon', description: 'Long context for research-heavy briefs' },
  { id: 'qwen3.8-max', name: 'Qwen 3.8 Max', description: 'Strong planning alternative with tool support' },
] as const

/**
 * Groq's text models (GET https://api.groq.com/openai/v1/models). Groq serves
 * open-weight models, so the ids carry a vendor prefix, and every chat model
 * streams. The gpt-oss pair is the only one with structured outputs and a
 * sensible price, which is why the defaults are those two.
 */
export const GROQ_MODELS = [
  { id: 'openai/gpt-oss-20b', name: 'GPT-OSS 20B', description: '$0.17/M in, JSON mode, reasoning. The Interpreter default on Groq.' },
  { id: 'openai/gpt-oss-120b', name: 'GPT-OSS 120B', description: '$0.33/M in, the strongest Groq model. The Strategist default on Groq.' },
  { id: 'qwen/qwen3.8-27b', name: 'Qwen 3.8 27B', description: 'Multimodal (text + images); better prose, ~2.5x the price of gpt-oss-120b' },
  { id: 'allam-2-7b', name: 'ALLaM 2 7B', description: 'Arabic-first, 4k context; too small for a full plan' },
] as const

export const OPENAI_MODELS = [
  { id: 'gpt-4o-mini', name: 'GPT-4o mini', description: 'Fast and cheap; vision. The Interpreter default on OpenAI.' },
  { id: 'gpt-4.1-mini', name: 'GPT-4.1 mini', description: 'Cheap, follows instructions closely. The Strategist default on OpenAI.' },
  { id: 'gpt-4.1', name: 'GPT-4.1', description: 'Stronger reasoning for big plans' },
  { id: 'gpt-4o', name: 'GPT-4o', description: 'Multimodal (text + images)' },
] as const

type FreebuffModelId = (typeof MODELS)[number]['id']
type GroqModelId = (typeof GROQ_MODELS)[number]['id']
type OpenAIModelId = (typeof OPENAI_MODELS)[number]['id']
export type ModelId = FreebuffModelId | GroqModelId | OpenAIModelId
export type ProviderId = 'freebuff' | 'groq' | 'openai'

/** The Freebuff API, unless OPENAI_BASE_URL says otherwise. */
export const FREEBUFF_API_URL = 'https://freebuff.com/api/v1/paid'
export const FREEBUFF_API_KEYS_URL = 'https://freebuff.com/account/api'
/**
 * Groq speaks the same OpenAI-compatible protocol: /chat/completions, /models,
 * bearer auth, SSE. Only the ids and the key differ.
 */
export const GROQ_API_URL = 'https://api.groq.com/openai/v1'
export const GROQ_API_KEYS_URL = 'https://console.groq.com/keys'
/** OpenAI itself: same protocol, key from platform.openai.com. */
export const OPENAI_API_URL = 'https://api.openai.com/v1'
export const OPENAI_API_KEYS_URL = 'https://platform.openai.com/api-keys'

/**
 * Two agents, two budgets: the Interpreter runs twice per turn on the cheap
 * model, the Strategist once on the reasoning model. Override either with the
 * AGENT_INTERPRETER_MODEL / AGENT_STRATEGIST_MODEL Worker variables.
 */
export const INTERPRETER_MODEL: ModelId = 'deepseek-v4.1-flash'
export const STRATEGIST_MODEL: ModelId = 'claude-sonnet-5-5'
/** Fallback when the configured model is unavailable or not allowed on the key. */
export const DEFAULT_MODEL: ModelId = INTERPRETER_MODEL

export type ProviderMeta = {
  id: ProviderId
  label: string
  url: string
  /** The environment variable the key is read from. */
  keyName: string
  keyUrl: string
  models: readonly { id: string; name: string; description: string }[]
  interpreter: ModelId
  strategist: ModelId
  fallback: ModelId
}

export const PROVIDERS: Record<ProviderId, ProviderMeta> = {
  freebuff: {
    id: 'freebuff',
    label: 'Freebuff',
    url: FREEBUFF_API_URL,
    keyName: 'OPENAI_API_KEY',
    keyUrl: FREEBUFF_API_KEYS_URL,
    models: MODELS,
    interpreter: INTERPRETER_MODEL,
    strategist: STRATEGIST_MODEL,
    fallback: DEFAULT_MODEL,
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    url: GROQ_API_URL,
    keyName: 'GROQ_API_KEY',
    keyUrl: GROQ_API_KEYS_URL,
    models: GROQ_MODELS,
    interpreter: 'openai/gpt-oss-20b',
    strategist: 'openai/gpt-oss-120b',
    fallback: 'openai/gpt-oss-20b',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    url: OPENAI_API_URL,
    keyName: 'OPENAI_API_KEY',
    keyUrl: OPENAI_API_KEYS_URL,
    models: OPENAI_MODELS,
    interpreter: 'gpt-4o-mini',
    strategist: 'gpt-4.1-mini',
    fallback: 'gpt-4o-mini',
  },
}

export const isKnownModel = (value: unknown): value is ModelId =>
  typeof value === 'string' &&
  (MODELS.some((model) => model.id === value) ||
    GROQ_MODELS.some((model) => model.id === value) ||
    OPENAI_MODELS.some((model) => model.id === value))

/** Whether a provider can actually serve this id, which is what overrides must satisfy. */
export const isProviderModel = (provider: ProviderId, value: unknown): value is ModelId =>
  typeof value === 'string' && PROVIDERS[provider].models.some((model) => model.id === value)

export const modelName = (id: string): string => [...MODELS, ...GROQ_MODELS, ...OPENAI_MODELS].find((model) => model.id === id)?.name ?? id

/** Per-user limits. Conversations are counted per local day (TIMEZONE). */
// Raised from 40: the owner uses the Coach all day and hit the limit mid-work.
export const DAILY_MESSAGE_LIMIT = 1000
/** How much of the thread the Interpreter re-reads. */
export const MAX_CONTEXT_MESSAGES = 14
export const MAX_MESSAGE_CHARS = 4_000_000
export const MAX_OUTPUT_TOKENS = 2_048
/**
 * Output budgets per agent call. A turn is at most two Interpreter calls and one
 * Strategist call. The Strategist needs the room: a five-milestone plan is ~3,000
 * tokens on a reasoning model, and cutting it off yields JSON that cannot parse.
 * Groq's gpt-oss-120b allows 8,000 tokens a minute, so this fits with the prompt.
 */
export const AGENT_TOKENS = { interpreter: 1_100, strategist: 4_096, explain: 1_100, think: 2_000, research: 2_000, analyst: 3_200, roadmap: 2_400, goalRoadmap: 2_400, goalTags: 2_000, skills: 2_600 }
/**
 * Ceiling for the one retry after a cut-off answer. A big plan (several goals,
 * each with milestones and tasks) can outgrow its budget, and failing the whole
 * turn for that is wrong: retry with more room and a compact shape instead.
 */
export const AGENT_RETRY_TOKENS = 8_192
/**
 * Called by Settings → Test connection; one tiny request, not a real turn.
 * Reasoning models spend the first tokens thinking, so this must be larger than
 * the one-word answer or the probe comes back empty.
 */
export const AI_PROBE_TOKENS = 64

/** The six specialist agents under Manzil Core, shown in the Coach agent panel. */
export const AGENTS = [
  { id: 'interpreter', name: 'Personal Interpreter', role: 'Understands language, intention, emotion and context.' },
  { id: 'researcher', name: 'Research & Strategy', role: 'Searches the web, reads sources and compares options.' },
  { id: 'planner', name: 'Execution & Planning', role: 'Turns strategy into dated milestones, tasks and roadmaps.' },
  { id: 'teacher', name: 'Learning & Teaching', role: 'Teaches a skill, gives practice and checks understanding.' },
  { id: 'accountability', name: 'Accountability', role: 'Tracks consistency and plans the smallest restart.' },
  { id: 'analyst', name: 'Progress Analyst', role: 'Reads progress and points to the next adjustment.' },
] as const

/** Shown on an empty conversation. */
export const SUGGESTIONS = [
  'I want to switch to a remote product job within 8 months, but I have no portfolio yet.',
  'Help me get fit enough to run a 10k in 12 weeks. I can train 3 evenings a week.',
  'I want to save 500,000 for a move next year on a salary of 180,000 a month.',
  'I keep starting side projects and abandoning them. I want to ship one this quarter.',
]

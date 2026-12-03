# Manzil — a two-agent goal system

You explain what you want in the way people actually talk. One AI works out what you mean, a second AI turns that into a dated, measurable plan, and you approve
every change before it touches your workspace.

- **Agent 1 — the Interpreter.** The only agent that talks to you. Reads your long-term context, your goals, your open work and the conversation. Separates what you
  confirmed from what it assumed from what is missing. Writes a structured brief, translates the plan back into plain language.
- **Agent 2 — the Strategist.** Never sees the chat. Receives only the brief plus your workspace state, and returns milestones, dated tasks, estimates, risks and
  follow-up questions. It can recommend anything; it cannot change anything.

## The protocol

```
you ──chat──▶ Interpreter ──Brief(JSON)──▶ Strategist
                    ▲                            │
                    └────── Strategy(JSON) ──────┘
                    │
              plain-language reply + proposal
                    │
              you approve / dismiss
```

**Why the brief is the whole handoff.** Sharing a chat transcript between two agents lets ambiguities leak forwards: the planner guesses at what the person meant and
nobody can see where it guessed. A typed brief makes the interpretation inspectable. It is stored as a message row with `payload.kind = 'brief'` and shown in the
Agent link panel, so every plan can be traced to the sentence that produced it.

`POST /api/chat` performs one turn:

1. `interpret()` — Interpreter call one. Returns `{ reply, readiness, brief, questions, memory[] }`. If `brief` is null the turn ends here: the reply is a question to
   you, and no planning is spent.
2. `strategize()` — only when there is a brief. Returns `{ assessment, approach, goal, milestones[], tasks[], risks[], questions[], confidence }`.
   Dates are coerced server-side: anything in the past becomes `null`, counts are capped at 5 milestones and 4 tasks each.
3. `explain()` — Interpreter call two. Returns `{ reply, proposal, questions[] }`: the message you read, plus the approval card's title, summary and rationale.
4. The reply, the brief and the strategy are persisted (the strategy is internal, visible to you only as an owner), a `proposals` row is created, and the stream
   emits `done` with the thread.

Malformed JSON is retried once with the model's own output quoted back at it. Every model call is bounded by tokens and by the per-user daily turn limit; a turn is
at most three calls.

**Any turn that changes your workspace goes through `proposals`.** Approving is one D1 batch: goal → milestones → tasks → proposal status. Rejecting only flips a
status. A plan cannot half-apply.

## Data model (D1 / SQLite)

| table | holds |
| --- | --- |
| `users` | account marker per `owner_sub`; every query is scoped by it |
| `profiles` | the long-term context you write yourself |
| `memories` | facts and assumptions the Interpreter extracted, with `confidence` |
| `goals` | objective, category, status, priority, horizon, target date, success metric, progress |
| `milestones` | ordered checkpoints per goal with a due date and status |
| `tasks` | the unit of work: goal, optional milestone, due date, estimate, status, `completed_at` |
| `habits` / `habit_logs` | repeating behaviours and one row per ticked day (unique per habit+day) |
| `threads` / `chat_messages` | conversations and every message, including `payload` JSON for briefs and strategies |
| `proposals` | the approval gate: `pending` → `approved` / `rejected`, with the full plan as JSON |

Goal progress is derived, not guessed: 60% completed tasks + 40% completed milestones, or 100% when the goal is marked achieved. Ticking a task recomputes the goal.

## The AI layer: Freebuff or Groq

The Worker is the only client: `src/worker/ai.ts` posts to `{base}/chat/completions` with `Authorization: Bearer $KEY` and reads `{base}/models` for capabilities,
cached for ten minutes per isolate. Both providers speak the same OpenAI-compatible protocol, so the transport is shared and only the base URL, the key name and
 the model ids differ. `PROVIDERS` in `src/shared/config.ts` holds both.

| | Freebuff (default) | Groq |
| --- | --- | --- |
| base URL | `https://freebuff.com/api/v1/paid` | `https://api.groq.com/openai/v1` |
| key | `OPENAI_API_KEY` | `GROQ_API_KEY` |
| Interpreter (2 calls/turn) | `deepseek-v4.1-flash` | `openai/gpt-oss-20b` |
| Strategist (1 call/turn) | `claude-sonnet-5-5` | `openai/gpt-oss-120b` |

**Choosing the provider.** `AI_PROVIDER=groq` (or `freebuff`) wins. Otherwise a Groq `OPENAI_BASE_URL` selects Groq, then whichever key is present — Freebuff first,
so adding a Groq key to a working Freebuff setup changes nothing. A deployment with only `GROQ_API_KEY` set therefore runs on Groq with no other configuration.

- **One model per role.** The Interpreter runs twice per turn on the cheap model; the Strategist depends on the reasoning model, which is why it gets the stronger
  one.
- **Overrides:** `AGENT_INTERPRETER_MODEL` / `AGENT_STRATEGIST_MODEL` must be an id the current provider serves; anything else is ignored, so a typo cannot pick an
  expensive or non-existent model.
- **Reasoning budget:** gpt-oss counts thinking against `max_tokens`, so Groq calls send `reasoning_effort` — `low` for the Interpreter, `medium` for the
  Strategist. At the default effort a small budget can be spent before the answer starts.
- **Fallback:** if the key is not allowed to use the configured model (`403 model_not_allowed`) or the model is gone (`404`), that call retries once on the
  provider's fallback model and logs one line. A plan still comes back.
- **Test it:** Settings → *Test connection* calls `GET /api/ai/check`, a one-word probe (`AI_PROBE_TOKENS`), and reports the model and its reply, or the provider's
  own reason (bad key, no credits, model not allowed, rate limit).
- **Errors** are mapped to sentences in `ai.ts`: `401` invalid key, `402` out of credits, `403` key paused / model not allowed, `404` model unavailable, `413`
  request too large, `429` rate-limited, `503` model down. A refused request costs nothing.

Add a key: locally in `.env` (`GROQ_API_KEY=` or `OPENAI_API_KEY=`, both git-ignored), and on the site in **Sites → Secrets → preview**. After the first deploy, a
secret set there reaches the Worker on the next request; the setup card in the Coach disappears by itself. Keys: https://console.groq.com/keys and
https://freebuff.com/account/api.

## Stack

- **React 19 + Vite 8 + Tailwind v4** for the app; Hono on a Cloudflare Worker for the API. One deploy, one origin, no CORS.
- **D1** instead of MongoDB. The brief asked for Mongo, but the free path that actually stays live here is Workers + D1: MongoDB's driver does not run on Workers and
  the Data API is deprecated, so a Mongo app needs a separate Node server and host. D1 is SQL with JSON columns where documents help, and it is included with the
  deploy. The data model is still document-oriented at the edges (briefs, strategies and proposals are JSON).
- **Sign in with Freebuff** for accounts; every row is scoped to the signed-in `sub`. On localhost without a client ID the app uses a loopback-only development
  user, which can never activate on a deployed origin.
- **Freebuff or Groq** (both OpenAI-compatible) for the two agents, with the key held server-side.

## Folder structure

```
src/
  shared/            contracts used by both sides
    config.ts        brand, model allowlist, limits, suggestions
    types.ts         every DTO and the two agent output shapes
    dates.ts         UTC day keys, week/month helpers
  worker/
    index.ts         routes + auth wrap
    env.ts, auth.ts  bindings, Freebuff auth, development user
    db.ts            schema (created on first request) + day helpers
    store.ts         all queries and mappers; context builders
    ai.ts            provider-aware AI client, streaming, error mapping
    validate.ts      input checks
    seed.ts          sample workspace for the development user
    agents/
      prompts.ts     the two agents' instructions (the product)
      orchestrator.ts structured calls, JSON parsing, retry, coercion
    routes/
      chat.ts        one two-agent turn, streamed as SSE
      proposals.ts   approve / reject
      goals.ts       goals + milestones
      tasks.ts       tasks
      habits.ts      habits + ticks
      memory.ts      profile + facts
      threads.ts     conversations
      plan.ts        overview + period buckets
      account.ts     /me, data reset
  app/
    App.tsx          query client, auth gate, routes
    components/      Shell, UI primitives, agent cards, composer, markdown
    lib/             api hooks, SSE client, formatting, conversation events
    pages/           Coach, Goals, GoalDetail, Plan, Habits, Insights, Memory, Settings, SignIn
```

## Run it

```sh
bun install
bun run dev        # http://localhost:5173 with local D1 (Miniflare)
bun run build      # dist/client (assets) + dist/manzil/index.js (Worker)
bun run typecheck
```

On localhost without a Freebuff client ID the app signs you in as a development user and seeds a small workspace (two goals, milestones, tasks, two habits). Until
an AI key (`GROQ_API_KEY` or `OPENAI_API_KEY`) is set the Coach shows a setup card; everything else works.

## Deploy it free

1. `sites_create`, then `sites_add_storage` for D1 named `DB`.
2. `sites_enable_auth` with `http://localhost:5173` as the local origin; put the development variables in `.env` to test real accounts locally.
3. `bun run build`, then `sites_deploy` with `deploy.json`.
4. Set `GROQ_API_KEY` (or `OPENAI_API_KEY`) in Sites → Secrets. The app unlocks on its own on the next request.

The key is a live credential: keep a monthly spend limit on it. The app's own ceilings are `DAILY_MESSAGE_LIMIT` turns per user per UTC day, bounded context, and
`AGENT_TOKENS` per call.

## Security

Every `/api/*` route requires a signed-in user, mutations require a same-origin request, and every read and write filters by `owner_sub`. Model ids come from a
server-side allowlist, so a client cannot name an expensive model. The key is read only in `src/worker/ai.ts`. Responses carrying personal data are
`Cache-Control: private, no-store`. The development user is loopback-only.

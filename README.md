# Solen

Solen is a persistent, memory-driven personal companion. Its job is to
remove mental load — the user should feel lighter after interacting with
Solen, not busier.

**Core philosophy:** _Now → What happened → What it means._ Solen is the
part of the user's life that remembers things so they do not have to.

This is a real application, not a demo. There is no mock production data:
if there is no real data, the app shows an honest empty state.

## Status

Current phase: **Phase 0 (foundation)** with the responsive shell and setup
states for Phase 1. See [Build phases](#build-phases) below.

## Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4,
  shadcn/ui, Zod, Lucide, TanStack Query, Zustand, XState
- **Backend/data:** Supabase (PostgreSQL, Auth, Row Level Security),
  pgvector-ready memory schema; Vercel-compatible
- **AI:** Local Ollama first, OpenRouter/OpenAI optional, local tool routing,
  and request caps
- **Voice:** Browser mic input and spoken replies; fuller voice mode is still a
  later phase
- **Orb:** CSS-rendered companion orb with stateful motion
- **Desktop:** Electron wrapper for tray presence while the local web app runs

## Getting started

Prerequisites: Node.js 20+, npm, a Supabase project, an OpenAI API key
(optional until cloud AI chat is needed), a Fish Audio API key (optional).

```bash
npm install

# 1. Configure environment
cp .env.example .env.local

# 2. Apply the database schema to your Supabase project
npx supabase link --project-ref <your-project-ref>
npx supabase db push

# 3. Run
npm run dev
```

For desktop presence, start the web app first, then run the Electron wrapper:

```bash
npm run dev
npm run dev:desktop
```

For local reminder checks outside the browser, keep the scheduler running:

```bash
npm run dev:scheduler
```

### Environment variables

See `.env.example`. Public values are read by the browser; provider keys are
**server-only** and are never referenced from client components, so they can
never be bundled into the client.

## Scripts

| Command                | Purpose             |
| ---------------------- | ------------------- |
| `npm run dev`          | Next.js dev server  |
| `npm run dev:desktop`  | Electron tray wrapper |
| `npm run dev:scheduler` | Local reminder scheduler |
| `npm run build`        | Production build    |
| `npm run lint`         | ESLint              |
| `npm run typecheck`    | `tsc --noEmit`      |
| `npm run test`         | Vitest (unit tests) |
| `npm run format`       | Prettier write      |
| `npm run format:check` | Prettier check      |

## Architecture

Layered App Router monolith:

```
src/
  app/                  # App Router pages
  components/           # orb/, chat/, layout/, sessions/, timers/,
                        # meals/, groceries/, memory/, ui/ (shadcn)
  features/             # page-level feature code (assistant, memory, …)
  lib/                  # ai/, voice/, supabase/, validation/, notifications/
  machines/             # XState machines (guided sessions, conversation)
  hooks/                # useTimers, usePressure, …
  stores/               # Zustand client state
  types/                # domain.ts, database.ts
  repositories/         # typed data access (Supabase impls + test fakes)
  services/             # pure domain services (pressure, timers, memory)
```

Key principles:

- **No business logic in UI.** Features orchestrate; services compute;
  repositories persist. Domain logic (pressure scoring, timer math, memory
  promotion) is pure and unit-tested.
- **RLS everywhere.** All access resolves through Supabase Row Level Security
  with the caller's JWT. The service-role client exists but is reserved for
  maintenance (account deletion, data export) and never exposed to requests.
- **Deterministic timers.** The AI model never tracks elapsed time; timers are
  timestamp math with `ends_at`/`started_at` (see `timers` table) and reload
  recovery.
- **Memory tiers.** `episodes` (what happened), `semantic_memories` (what it
  means, with full provenance: statement, category, source, confidence,
  status, supporting episodes, evidence count, first/last observed, privacy
  scope, superseded-by). Episodic → semantic promotion requires explicit
  user confirmation **or** repeated evidence. Corrections are append-only.
- **Provider abstractions.** `lib/ai` (OpenAI preferred, OpenRouter optional)
  and `lib/voice` (Fish Audio) are behind typed providers so models can be
  swapped. Keys are read server-side only.
- **Cost controls first.** Assistant requests are trimmed to bounded recent
  context, output tokens are capped, and hourly request limits apply before
  any provider call. Without `OPENAI_API_KEY` or `OPENROUTER_API_KEY`, chat uses
  deterministic local fallback instead of spending money.

## Database

Migrations live in `supabase/migrations/`:

1. `0001_identity.sql` — enums, helpers, profiles, households
2. `0002_conversations.sql` — conversations, messages, working context
3. `0003_memory.sql` — episodes, semantic memories, evidence, corrections, imports
4. `0004_sessions_timers.sql` — guided sessions, session steps, timers
5. `0005_lifestyle.sql` — groceries, recipes, meal plans, logs, reminders, playlists
6. `0006_config.sql` — goals, projects, preferences, briefs, parking lot, audit
7. `0007_extensions.sql` — grants, pg_trgm + pgvector (guarded, best-effort)

All tables use UUID primary keys, `timestamptz` timestamps, FK constraints,
and Row Level Security. Household-shared rows are visible to active members;
private data (weight, emotional check-ins, private memories) is owner-only.

## Build phases

- **Phase 0 — foundation** (current): project init, tooling, env validation,
  Supabase schema, architecture, tests, README.
- **Phase 1 — auth & onboarding:** sign-up, profile creation, responsive shell,
  real empty states.
- **Phase 2 — memory:** CRUD, correction/provenance, memory UI.
- **Phase 3 — chat:** conversation shell, persona behavior, pressure engine,
  OpenAI provider, optional OpenRouter fallback, persisted conversations.
- **Phase 4 — orb:** shader orb, states, theme system.
- **Phase 5 — guided sessions:** session engine, timers, Presence Mode.
- **Phase 6 — groceries/meals/recipes/cooking.**
- **Phase 7 — Fish Audio voice.**
- **Phase 8 — reminders, progress, household sharing.**
- **Phase 9 — coding mode, workout mode, music orchestration.**
- **Phase 10 — PWA, mobile hardening, security, a11y, E2E, deployment docs.**

Validation after each phase: `npm run lint`, `npm run typecheck`,
`npm run test`, `npm run build`. Fix failures before moving on.

## Security

- Provider keys are server-side only (`OPENAI_API_KEY`, `OPENROUTER_API_KEY`,
  `FISH_AUDIO_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) — never in the browser.
- All AI input/output is Zod-validated. The model can propose actions, but
  every side effect runs through authenticated server code under RLS.
- No arbitrary AI SQL; no arbitrary AI HTTP requests.
- File access, voice calls, and listening modes require explicit permission
  surfaces before tools are connected. Solen should preview intended writes,
  show visible listening state, and keep transcripts deletable.
- Account deletion and data export are planned as server-side maintenance
  operations via the service-role client (Phase 10).

## Known limitations

- Features are gated on real configuration: without a Supabase project the
  app cannot store data; the UI shows "Needs setup" honestly.
- pgvector embeddings are schema-ready but unused until an embedding provider
  is configured; retrieval is structured + trigram first.
- Orb (R3F), voice, chat, and memory UIs are scheduled in their phases.

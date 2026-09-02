# Flow Architect — Architecture Design

## Context

Flow Architect is an AI-powered yoga sequencing coach. A teacher supplies class duration, student level, peak pose, theme, teaching style, and optional notes; an LLM (via OpenRouter) generates a structured class sequence (warm-up → peak-pose prep → balanced main sequence → cooldown → savasana), which the teacher can save and revisit. The AI generation step is the entire reason the product exists — without it this is just a sequence-storage CRUD app.

**Non-negotiable constraints:**
- No RAG in this MVP.
- All LLM calls happen server-side only; `OPENROUTER_API_KEY` never reaches the browser.
- Every user-data table has RLS, owner-scoped via `auth.uid()`.
- No service-role key in browser-accessible code.
- Signed-out users cannot reach protected routes.
- Both Server Actions are independent security boundaries — each re-verifies the session itself and never trusts client-supplied data, including a previously-server-issued sequence object or a client-supplied `user_id`.

## Grounding in the existing repo

- Auth is already fully scaffolded: `lib/supabase/client.ts` (browser client), `lib/supabase/server.ts` (per-request server client), `lib/supabase/proxy.ts` (`updateSession`, redirects unauthenticated users), root `proxy.ts` (Next.js middleware, matcher covers virtually all routes). Login/sign-up/forgot-password/update-password/confirm flows all exist and work — reused as-is, not redesigned.
- No `sequences` table, no migrations, no `supabase/` directory yet — greenfield for the data model.
- Playwright is not installed (no `@playwright/test`, no config, no `node_modules` present) — added from scratch.
- No AI/LLM SDK present — plain server-side `fetch` to OpenRouter.
- `.env.example` only has `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — `OPENROUTER_API_KEY` (server-only) is new.
- shadcn is configured (style "new-york", RSC on) but missing `textarea`/`select`/`form` primitives needed for the Create Sequence form — add via `npx shadcn add`.
- `next.config.ts` sets `cacheComponents: true` (experimental) — per-user reads (My Sequences, dashboard) must be explicitly dynamic, not inadvertently cached across users.
- No `zod` (or equivalent) dependency yet — needed for the shared input/output schemas below.

## Decisions

- **Storage**: single `sequences` table — scalar input columns plus one `jsonb` column for the validated generated sequence. Rejected a normalized `sequence_steps` child table: no MVP query need for it.
- **AI output shape**: structured JSON, validated server-side with `zod` against a shared schema. Rejected freeform markdown: too weak a contract for consistent rendering.
- **Lifecycle**: view-only for MVP — create, save, list, view. No edit, no delete. Rejected full CRUD: not in the stated MVP scope; can be added later as an isolated change.
- **AI in tests**: hybrid. Most Playwright specs mock the OpenRouter call (fast, deterministic, free); exactly one dedicated real-API E2E test exists, kept in its own file/npm script excluded from the default test run, asserting structural validity (zod shape) without asserting exact model wording. Never exposes the key to browser/test code; no client-side OpenRouter integration.
- **Generate/save flow**: two-step. `generateSequenceAction` produces an unsaved preview; an explicit `saveSequenceAction` persists it. Regenerating replaces the preview in UI state; nothing hits Supabase until Save is clicked. Rejected combining generate+save into one action (would leave undeletable unwanted rows given the no-delete MVP scope) and rejected a Route Handler in place of a Server Action (more code, no security benefit).

## Design

### Database schema

```sql
create table sequences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  duration_minutes int not null,
  student_level text not null,
  peak_pose text not null,
  theme text,
  teaching_style text not null,
  additional_instructions text,
  generated_sequence jsonb not null,
  created_at timestamptz not null default now()
);
alter table sequences enable row level security;
```

`generated_sequence` (and the scalar input shape) each get one shared `zod` schema in `lib/schemas/sequence.ts`, imported by both Server Actions, the OpenRouter DAL, and the display component — one contract, validated independently at every boundary that touches it.

### RLS — minimal by design

Only the two operations the app performs get policies; no update/delete policy exists at all, not even a restrictive one:

```sql
create policy "select own sequences" on sequences
  for select using (auth.uid() = user_id);
create policy "insert own sequences" on sequences
  for insert with check (auth.uid() = user_id);
```

`getSequence`/`listSequences` rely on RLS alone for ownership — a non-owner's query simply returns no row, which is also the cross-user-privacy enforcement mechanism for the `/dashboard/sequences/[id]` page. No separate manual ownership check is needed on top of RLS for reads.

### Routes & components

- `app/dashboard/layout.tsx` — the single place the whole `/dashboard` subtree's auth recheck lives (session check + redirect), so every nested route inherits it automatically; sits on top of the existing global middleware as a second layer. New pages under `/dashboard` can't forget this.
- `app/dashboard/page.tsx` — dashboard home.
- `app/dashboard/create/page.tsx` + `create-sequence-form.tsx` (client) — the input form (needs `shadcn add textarea select form`); calls `generateSequenceAction`, holds the returned preview in client state, offers Regenerate (calls the action again, replaces state) and Save (calls `saveSequenceAction`).
- `app/dashboard/create/actions.ts` — `'use server'`, thin: `generateSequenceAction`, `saveSequenceAction` (full logic below).
- `data/openrouter.ts` — `server-only`, one function: `generateSequence(input): Promise<GeneratedSequence>` (the actual fetch + OpenRouter-specific request shaping).
- `data/sequences.ts` — `server-only`, plain functions: `saveSequence(userId, input, sequence)`, `getSequence(userId, id)`, `listSequences(userId)`. No repository/service class — each is a single query.
- `app/dashboard/sequences/page.tsx` — My Sequences list.
- `app/dashboard/sequences/[id]/page.tsx` — view one saved sequence.
- `sequence-display.tsx` — shared render component used by both the create-preview and the saved-view page.

### Server Actions — independent security boundaries

All schema checks below use `safeParse` (or an equivalent try/catch), never a bare `.parse()` — a validation failure becomes a typed error result per the Error Handling section, not a thrown exception crossing the server/client boundary.

```
generateSequenceAction(rawInput):
  1. session = auth check — if none: return { ok:false, error:'unauthorized' }
  2. input = sequenceInputSchema.safeParse(rawInput)  — on failure: return { ok:false, error:'invalid_input' }
  3. sequence = await generateSequence(input)          — DAL → OpenRouter; on failure: return { ok:false, error:'generation_failed' }
  4. generatedSequenceSchema.safeParse(sequence)       — on failure: return { ok:false, error:'invalid_sequence' }
  5. return { ok:true, input, sequence }                // NOT persisted

saveSequenceAction(rawInput, rawSequence):
  1. session = auth check — independent; no assumption carried over from generate — on failure: return { ok:false, error:'unauthorized' }
  2. input = sequenceInputSchema.safeParse(rawInput)          — on failure: return { ok:false, error:'invalid_input' }
  3. sequence = generatedSequenceSchema.safeParse(rawSequence) — on failure: return { ok:false, error:'invalid_sequence' } (also logged server-side); client payload never trusted
  4. userId = session.user.id                                  // user_id NEVER read from client payload
  5. await saveSequence(userId, input, sequence)                — DAL → Supabase insert; on failure: return { ok:false, error:'save_failed' }
```

### Error handling

Typed error results, not exceptions crossing the server/client boundary: `unauthorized` (client treats as session-expired → redirect to login, distinct from other errors), `invalid_input`, `invalid_sequence` (also logged server-side — signal of tampering or a real bug, and never partially inserted), `generation_failed`, `save_failed`. Preview state stays on screen on any save failure so nothing is lost.

### Testing strategy (Playwright)

- `auth.spec.ts` — sign up, sign in, sign out, protected-route redirect when signed out.
- `sequence-generation.spec.ts` — mocked OpenRouter response (Playwright route interception); covers form validation, preview render, regenerate-replaces-preview, save, and display. Fast, deterministic, runs every time.
- `sequence-generation.real.spec.ts` — the one real-OpenRouter E2E test: signs in, submits valid params, exercises the actual server-side integration end to end via the normal app flow, asserts a non-empty structurally-valid (zod-shaped) result without asserting exact wording. Own file/npm script (`test:real-ai`), excluded from the default test run.
- `privacy.spec.ts` — two test users; user B attempts to view user A's sequence by direct URL, confirms it's inaccessible (RLS-backed).
- **Known gap, stated explicitly rather than papered over**: a forged/tampered `saveSequenceAction` payload is not covered by a dedicated adversarial Playwright test — forging a Server Action call means replicating Next's internal action-invocation protocol, not a real UI flow, and is impractical/low-value for E2E. That guarantee instead comes from the schema re-validation inside the action itself, which every real save test already exercises.

### Env vars

New: `OPENROUTER_API_KEY` (server-only, never `NEXT_PUBLIC_`). No service-role key needed anywhere — the user's own authenticated Supabase client plus RLS is sufficient for this MVP's read/write pattern.

### Simplest implementation order

1. DB migration (table + RLS).
2. `lib/schemas/sequence.ts` (shared zod schemas) + `data/openrouter.ts` + `data/sequences.ts`.
3. Server Actions (`generateSequenceAction`, `saveSequenceAction`).
4. Create Sequence form + preview UI (generate/regenerate/save).
5. My Sequences list + view pages.
6. Playwright: auth → mocked generation/persistence/privacy → real-AI test last.

### Main security risks to watch

`OPENROUTER_API_KEY` leaking via accidental `NEXT_PUBLIC_` prefix or client-side import; unvalidated AI output being saved or rendered; either action trusting client-supplied data (`user_id`, or a sequence object) instead of re-deriving/re-validating everything from the current session; RLS drift if a future change adds update/delete without a matching policy.

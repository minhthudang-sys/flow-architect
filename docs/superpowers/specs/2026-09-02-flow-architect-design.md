# Flow Architect — Architecture Design

## Context

Flow Architect is an AI-powered yoga sequencing coach. A teacher supplies class duration, student level, peak pose, theme, teaching style, and optional notes; an LLM (via OpenRouter) generates a structured class sequence (warm-up → peak-pose prep → balanced main sequence → cooldown → savasana), which the teacher can save and revisit. The AI generation step is the entire reason the product exists — without it this is just a sequence-storage CRUD app.

**Non-negotiable constraints:**
- No RAG in this MVP.
- All LLM calls happen server-side only; `OPENROUTER_API_KEY` never reaches the browser.
- Every user-data table has RLS, owner-scoped via `auth.uid()`.
- No service-role key in browser-accessible code.
- Signed-out users cannot reach protected routes.
- Both Server Actions are independent security boundaries — each independently re-verifies the caller's identity via Supabase's verified `getClaims()` (never `getSession()`, whose user object is not guaranteed to have been revalidated against the auth server) and never trusts client-supplied data, including a previously-server-issued sequence object or a client-supplied `user_id`.

## Grounding in the existing repo

- Auth is already fully scaffolded: `lib/supabase/client.ts` (browser client), `lib/supabase/server.ts` (per-request server client), `lib/supabase/proxy.ts` (`updateSession`, redirects unauthenticated users), root `proxy.ts` (Next.js middleware, matcher covers virtually all routes). Login/sign-up/forgot-password/update-password/confirm flows all exist and work — reused as-is, not redesigned. The existing code already consistently uses `supabase.auth.getClaims()` (never `getSession()`) for authorization checks — every new check in this design follows that same pattern.
- No `sequences` table, no migrations, no `supabase/` directory yet — greenfield for the data model.
- Playwright is not installed (no `@playwright/test`, no config, no `node_modules` present) — added from scratch.
- No AI/LLM SDK present — plain server-side `fetch` to OpenRouter.
- `.env.example` only has `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — `OPENROUTER_API_KEY` (server-only) is new.
- shadcn is configured (style "new-york", RSC on) but missing `textarea`/`select`/`form` primitives needed for the Create Sequence form — add via `npx shadcn add`.
- `next.config.ts` sets `cacheComponents: true` — under this model, nothing is cached unless a function/component explicitly opts in with `'use cache'`; everything else (including cookie/session reads) is dynamic by default. The concrete risk isn't accidental default caching, it's a *later* change adding `'use cache'` to a per-user read without keying it correctly — see the Caching invariant in Design below.
- No `zod` (or equivalent) dependency yet — needed for the shared input/output schemas below.

## Decisions

- **Storage**: single `sequences` table — scalar input columns plus one `jsonb` column for the validated generated sequence. Rejected a normalized `sequence_steps` child table: no MVP query need for it.
- **AI output shape**: structured JSON, validated server-side with `zod` against a shared schema. Rejected freeform markdown: too weak a contract for consistent rendering.
- **Lifecycle**: view-only for MVP — create, save, list, view. No edit, no delete. Rejected full CRUD: not in the stated MVP scope; can be added later as an isolated change.
- **AI in tests**: hybrid, via a server-only test seam — not Playwright network interception, which cannot see a Server Action's server-to-server `fetch` to OpenRouter (`page.route()`/`browserContext.route()` only intercept requests the *browser* makes). `data/openrouter.ts` branches on a server-only env var (`OPENROUTER_TEST_MODE`, set only in the Playwright test runner's own environment, never in Vercel Production/Preview) to return a canned deterministic `GeneratedSequence` instead of calling OpenRouter — un-settable by any client request (no header/cookie/query-param path to it), so it's not a production-reachable bypass. Most Playwright specs run against this deterministic path (fast, free); exactly one dedicated real-API E2E test runs without it, in its own file/npm script excluded from the default test run. Never exposes the key to browser/test code; no client-side OpenRouter integration.
- **Generate/save flow**: two-step. `generateSequenceAction` produces an unsaved preview; an explicit `saveSequenceAction` persists it. Regenerating replaces the preview in UI state; nothing hits Supabase until Save is clicked. Rejected combining generate+save into one action (would leave undeletable unwanted rows given the no-delete MVP scope) and rejected a Route Handler in place of a Server Action (more code, no security benefit).

## Design

### Database schema

```sql
create table public.sequences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  duration_minutes int not null,
  student_level text not null,
  peak_pose text not null,
  theme text,
  teaching_style text not null,
  additional_instructions text,
  generated_sequence jsonb not null,
  model text not null,
  created_at timestamptz not null default now()
);
```
(RLS enablement and grants are in the RLS section below — schema-qualified `public.sequences` throughout, to match the explicit grants that section requires.)

`model` records which OpenRouter model actually produced the sequence — read from the OpenRouter API response's own `model` field (the model that served the request), not just echoed back from what was requested, so it stays accurate under any provider-side routing/fallback.

`generated_sequence` (and the scalar input shape) each get one shared `zod` schema in `lib/schemas/sequence.ts`, imported by both Server Actions and the OpenRouter DAL — one contract, validated independently at every trust boundary that touches it: raw form input inside the action, OpenRouter's output server-side, and the sequence/input again when they return from the browser to `saveSequenceAction`. `sequence-display.tsx` is the one exception — it consumes the inferred `GeneratedSequence` TypeScript type (`z.infer<typeof generatedSequenceSchema>`) as trusted props and does not re-validate, since it only ever receives data that already passed through one of those boundaries.

### RLS — minimal by design

Only the two operations the app performs get policies; no update/delete policy exists at all, not even a restrictive one. Two things verified against current Supabase docs/CLI skill guidance while writing this, both incorporated below:

- **Grants are required in addition to RLS.** As of a 2026-04-28 Supabase platform change, new tables in `public` are no longer exposed to the Data API by default — RLS alone is not sufficient, an explicit `grant` is also required or every request fails with a `42501` permission error regardless of policies. No grant is given to `anon` at all: this app requires authentication for any sequence access, so unauthenticated requests should fail at the grant layer, not just the RLS layer.
- **`to authenticated` + `(select auth.uid())`, not bare `auth.uid()` or `auth.role()`.** `auth.role() = 'authenticated'` is deprecated and breaks silently if anonymous sign-ins are ever enabled (anonymous users also carry the `authenticated` Postgres role). The `to authenticated` clause on the policy itself is the correct role check; wrapping `auth.uid()` in `select` is Supabase's documented pattern for better per-row query plan caching.

```sql
alter table public.sequences enable row level security;

grant select, insert on public.sequences to authenticated;

create policy "select own sequences"
on public.sequences for select
to authenticated
using ( (select auth.uid()) = user_id );

create policy "insert own sequences"
on public.sequences for insert
to authenticated
with check ( (select auth.uid()) = user_id );
```

`getSequence`/`listSequences` rely on RLS alone for ownership — a non-owner's query simply returns no row, which is also the cross-user-privacy enforcement mechanism for the `/dashboard/sequences/[id]` page. No separate manual ownership check is needed on top of RLS for reads.

### Caching — `cacheComponents` invariant

Under Cache Components (`cacheComponents: true`), nothing is cached by default — a function/component is only cached if it explicitly opts in with `'use cache'`; `cookies()`/`headers()` reads are disallowed inside `'use cache'` unless the value is passed in as an argument (which then becomes part of the cache key automatically), so the framework already guards against the naive failure mode. The MVP invariant is simpler than that guard alone: **none of `app/dashboard/**`, `getSequence`, or `listSequences` use `'use cache'` at all** — they stay ordinary dynamic reads, scoped per-request by RLS plus the verified `userId` from `getClaims()`. If a future change adds caching to any per-user read, `userId` must be an explicit function argument (never a closed-over cookie value) so it's part of the cache key, and no `cacheTag`/`revalidateTag` may be shared across users' entries.

### Routes & components

- `app/dashboard/layout.tsx` — the single place the whole `/dashboard` subtree's auth recheck lives (`supabase.auth.getClaims()` + redirect if unauthenticated), so every nested route inherits it automatically; sits on top of the existing global middleware as a second layer. New pages under `/dashboard` can't forget this.
- `app/dashboard/page.tsx` — dashboard home.
- `app/dashboard/create/page.tsx` + `create-sequence-form.tsx` (client) — the input form (needs `shadcn add textarea select form`); calls `generateSequenceAction`, holds the returned preview in client state, offers Regenerate (calls the action again, replaces state) and Save (calls `saveSequenceAction`).
- `app/dashboard/create/actions.ts` — `'use server'`, thin: `generateSequenceAction`, `saveSequenceAction` (full logic below).
- `data/openrouter.ts` — `server-only`, one function: `generateSequence(input): Promise<{ sequence: GeneratedSequence; model: string }>` (the actual fetch + OpenRouter-specific request shaping, plus the `OPENROUTER_TEST_MODE` branch described in the AI-in-tests decision above).
- `data/sequences.ts` — `server-only`, plain functions: `saveSequence(userId, input, sequence, model)`, `getSequence(userId, id)`, `listSequences(userId)`. No repository/service class — each is a single query. None of these use `'use cache'` (see Caching invariant below).
- `app/dashboard/sequences/page.tsx` — My Sequences list.
- `app/dashboard/sequences/[id]/page.tsx` — view one saved sequence.
- `sequence-display.tsx` — shared render component used by both the create-preview and the saved-view page.

### Server Actions — independent security boundaries

All schema checks below use `safeParse` (or an equivalent try/catch), never a bare `.parse()` — a validation failure becomes a typed error result per the Error Handling section, not a thrown exception crossing the server/client boundary.

```
generateSequenceAction(rawInput):
  1. { data: claims, error } = await supabase.auth.getClaims() — if error/no claims: return { ok:false, error:'unauthorized' }
  2. input = sequenceInputSchema.safeParse(rawInput)  — on failure: return { ok:false, error:'invalid_input' }
  3. { sequence, model } = await generateSequence(input)  — DAL → OpenRouter; on failure: return { ok:false, error:'generation_failed' }
  4. generatedSequenceSchema.safeParse(sequence)       — on failure: return { ok:false, error:'invalid_sequence' }
  5. return { ok:true, input, sequence, model }         // NOT persisted

saveSequenceAction(rawInput, rawSequence, rawModel):
  1. { data: claims, error } = await supabase.auth.getClaims() — independent call; no assumption carried over from generate — on error/no claims: return { ok:false, error:'unauthorized' }
  2. input = sequenceInputSchema.safeParse(rawInput)          — on failure: return { ok:false, error:'invalid_input' }
  3. sequence = generatedSequenceSchema.safeParse(rawSequence) — on failure: return { ok:false, error:'invalid_sequence' } (also logged server-side); client payload never trusted
  4. model = non-empty-string check on rawModel                — same reasoning: it round-tripped through the browser, re-validated, not trusted blindly
  5. userId = claims.sub (from the verified getClaims() result) // user_id NEVER read from client payload
  6. await saveSequence(userId, input, sequence, model)          — DAL → Supabase insert; on failure: return { ok:false, error:'save_failed' }
```

### Error handling

Typed error results, not exceptions crossing the server/client boundary: `unauthorized` (client treats as session-expired → redirect to login, distinct from other errors), `invalid_input`, `invalid_sequence` (also logged server-side — signal of tampering or a real bug, and never partially inserted), `generation_failed`, `save_failed`. Preview state stays on screen on any save failure so nothing is lost.

### Testing strategy (Playwright)

- `auth.spec.ts` — sign up, sign in, sign out, protected-route redirect when signed out.
- `sequence-generation.spec.ts` — runs with `OPENROUTER_TEST_MODE` set, so `data/openrouter.ts` returns a canned deterministic response instead of calling OpenRouter (see the AI-in-tests decision — this is a server-only env-gated seam, not Playwright network interception, which can't see a Server Action's server-to-server call). Covers form validation, preview render, regenerate-replaces-preview, save, and display. Fast, free, runs every time.
- `sequence-generation.real.spec.ts` — the one real-OpenRouter E2E test, run without the test-mode env var: signs in, submits valid params, exercises the actual server-side integration end to end via the normal app flow. Successful rendering only happens after server-side Zod validation of the OpenRouter response has already passed — so the test itself asserts the *visible outcome* (a non-empty rendered sequence with the expected structural sections: warm-up, peak-pose prep, main sequence, cooldown, savasana all present in the DOM), not the Zod object directly; it doesn't assert exact model wording. Own file/npm script (`test:real-ai`), excluded from the default test run.
- `privacy.spec.ts` — two test users; user B attempts to view user A's sequence by direct URL, confirms it's inaccessible (RLS-backed).
- **Known gap, stated explicitly rather than papered over**: a forged/tampered `saveSequenceAction` payload is not covered by a dedicated adversarial Playwright test — forging a Server Action call means replicating Next's internal action-invocation protocol, not a real UI flow, and is impractical/low-value for E2E. That guarantee instead comes from the schema re-validation inside the action itself, which every real save test already exercises.

### Env vars

New: `OPENROUTER_API_KEY` (server-only, never `NEXT_PUBLIC_`). No service-role key needed anywhere — the user's own authenticated Supabase client plus RLS is sufficient for this MVP's read/write pattern. `OPENROUTER_TEST_MODE` is also new and server-only: set only in the Playwright test runner's environment (e.g. `playwright.config.ts`'s `webServer.env`, or a local `.env.test` never deployed), and deliberately absent from Vercel's Production and Preview environment variables — its absence is what keeps the deterministic test path unreachable in any real deployment.

### Simplest implementation order

1. DB migration (table + RLS).
2. `lib/schemas/sequence.ts` (shared zod schemas) + `data/openrouter.ts` + `data/sequences.ts`.
3. Server Actions (`generateSequenceAction`, `saveSequenceAction`).
4. Create Sequence form + preview UI (generate/regenerate/save).
5. My Sequences list + view pages.
6. Playwright: auth → mocked generation/persistence/privacy → real-AI test last.

### Main security risks to watch

`OPENROUTER_API_KEY` leaking via accidental `NEXT_PUBLIC_` prefix or client-side import; unvalidated AI output being saved or rendered; either action trusting client-supplied data (`user_id`, a sequence object, or a model string) instead of re-deriving/re-validating everything from the current verified identity; a future check using `getSession()` instead of `getClaims()`; `OPENROUTER_TEST_MODE` ever being set in a real deployment environment; a future `'use cache'` added to a per-user read without `userId` as an explicit argument; RLS drift if a future change adds update/delete without a matching policy.

## RAG scope

RAG is intentionally **out of scope for the MVP**. The first version of Flow Architect generates sequences from structured user inputs, the system prompt, and the selected OpenRouter model — no embeddings, vector search, pgvector tables, retrieval pipeline, or external knowledge base are required for the initial release.

The architecture should remain compatible with a later RAG iteration. A future version may add retrieval over user-owned content such as previously saved sequences, teaching notes, uploaded yoga teacher-training material, or anatomy/sequencing references. The likely future flow: user request → retrieve relevant user-owned documents or previous sequences → inject retrieved context into the server-side generation prompt → generate a new sequence grounded in that context.

Any future RAG implementation must:
- keep all embedding and LLM calls server-side;
- use `openai/text-embedding-3-small`;
- use `vector(1536)` for embeddings;
- keep retrieval data owner-scoped with RLS;
- never mix one user's retrieved context with another user's data;
- preserve the existing non-RAG generation flow as a fallback where appropriate.

Do not add RAG infrastructure during the MVP unless explicitly requested.

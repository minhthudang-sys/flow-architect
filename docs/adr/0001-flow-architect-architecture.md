# ADR 0001 — Server-rendered, server-only AI generation with a preview-then-save flow

- **Status:** Accepted
- **Decided:** 2026-09-02 (implemented across PRs #1–#7; recorded retrospectively 2026-09-04)
- **Supersedes / superseded by:** —
- **Related:** [`docs/superpowers/specs/2026-09-02-flow-architect-design.md`](../superpowers/specs/2026-09-02-flow-architect-design.md), [`reflection.md`](../../reflection.md), [`CLAUDE.md`](../../CLAUDE.md)

## Context

Flow Architect is an AI sequencing coach for yoga teachers. A teacher supplies class
parameters — duration, student level, peak pose, teaching style, optional theme and notes —
and an LLM drafts a complete structured class (warm-up → peak-pose prep → main sequence →
cooldown → savasana, plus teaching notes). The teacher previews it, regenerates freely, and
saves what works.

Three properties of the problem drove the architecture:

1. **The model call *is* the product.** Remove it and the app is an empty form over a table.
   Everything else — auth, persistence, UI — exists to serve one expensive, latency-heavy,
   billed call.
2. **That call needs a credential the browser must never see.** `OPENROUTER_API_KEY` is a
   spendable secret; a single client-side import or `NEXT_PUBLIC_` prefix is a total loss.
3. **The data is other people's notes.** The *Additional instructions* field literally
   invites health details about named students ("one student is pregnant"). Sequences are
   private to their author, and that has to hold under direct-URL access, not just in the UI.

Starting point: the Next.js + Supabase starter (App Router, `cacheComponents: true`,
Supabase Auth already wired through middleware). No data model, no AI integration, no tests.

## Decision

Build the whole feature as **server-rendered React with two Server Actions**, with the LLM
call isolated behind a `server-only` module and persistence guarded by Postgres RLS. The
constituent choices:

### D1 — Server Actions, not Route Handlers

`generateSequenceAction` and `saveSequenceAction` in
[`app/dashboard/create/actions.ts`](../../app/dashboard/create/actions.ts) are the only
entry points to the AI and to writes. A Route Handler would have been more code (fetch
wrappers, hand-rolled JSON contracts, manual serialization) for no security benefit — an
action and a handler are equally public, and both must authenticate identically.

### D2 — Two steps: generate → preview → save

Generation returns an unsaved preview held in client state. Nothing is written until the
teacher clicks Save. Regenerating replaces the preview. Combining generate and save into one
action would have left undeletable junk rows, because the MVP deliberately ships no delete
path.

### D3 — Plain `fetch` to OpenRouter, no AI SDK

[`data/openrouter.ts`](../../data/openrouter.ts) is one `fetch` to
`https://openrouter.ai/api/v1/chat/completions` against `anthropic/claude-sonnet-4.5`. One
non-streaming call to one endpoint does not justify a framework. The file opens with
`import 'server-only'`, so a client-side import is a build error rather than a leaked key.

### D4 — A hard output contract, validated at every trust boundary

The model must return JSON in a fixed shape. That output is parsed and checked against
`generatedSequenceSchema` in [`lib/schemas/sequence.ts`](../../lib/schemas/sequence.ts)
*before* it is rendered or persisted, with **bounded** string lengths and array lengths —
so an authenticated user replaying a payload directly cannot persist unbounded data. One
schema is shared by the action, the DAL and the display types.

The contract is not self-enforcing: Anthropic models routed through OpenRouter do not
reliably honour `response_format: { type: 'json_object' }`, and still sometimes wrap the JSON
in a ```` ```json ```` fence. `stripMarkdownFences()` handles that, then Zod decides. Model
output is never trusted as-is.

### D5 — One table; the sequence stored as `jsonb`

`public.sequences` holds the scalar inputs as columns and the validated generated sequence
as a single `jsonb` column, plus the `model` that actually served the request (read from
OpenRouter's own `body.model`, so it stays accurate under provider-side routing). A
normalized `sequence_steps` child table was rejected: no query in the app looks inside a
sequence.

### D6 — RLS is the authorization mechanism, and it needs explicit grants

RLS is enabled on `sequences` with owner-scoped `select`/`insert` policies on
`(select auth.uid())`, granted `to authenticated` only — never `anon`. Only the two
operations the app performs get policies; there is no update or delete policy at all.
Cross-user reads fail by returning no row, which is what the privacy test asserts.

The explicit `grant select, insert … to authenticated` is not redundant: since the
2026-04-28 Supabase platform change, a new `public` table is not exposed to the Data API by
default, and without the grant every request fails `42501` regardless of policy.

### D7 — Each Server Action is an independent security boundary

`saveSequenceAction` makes its own `supabase.auth.getClaims()` call and re-validates the
input, the sequence and the model string from scratch. It assumes nothing from the generate
action that preceded it in the same flow, and derives `user_id` from the verified claim —
**never** from the client payload. `getClaims()` (local JWT signature verification) is used
for all authorization, never `getSession()`.

### D8 — AI in tests: a server-only env seam, not network interception

Playwright's `page.route()` cannot see a Server Action's server-to-server `fetch`.
`data/openrouter.ts` therefore branches on `OPENROUTER_TEST_MODE`, a server-only variable
set solely by the Playwright runner, absent from `.env.example`, and never set in Vercel
Production or Preview. There is no header, cookie or query-param path to it, so it is not a
production-reachable bypass. One dedicated spec (`npm run test:real-ai`) runs with the flag
unset and is the only test that can catch a real integration break — which it has.

### D9 — Best-effort in-memory rate limiting on the billed call

10 generations per user per minute, in a process-local `Map`
([`lib/rate-limit.ts`](../../lib/rate-limit.ts)). Not distributed; counts reset on cold
start and are per-instance.

### D10 — No RAG

A sequence is generated from parameters, not retrieved from a corpus. The design doc records
exactly what a future retrieval layer would have to satisfy rather than leaving the boundary
vague.

### D11 — Nothing opts into `'use cache'`

Under `cacheComponents: true` nothing is cached unless it opts in. No per-user read —
`getSequence`, `listSequences`, anything under `app/dashboard/**` — opts in. They stay
ordinary dynamic reads scoped by RLS plus the verified `userId`.

## Alternatives considered

| Alternative | Why rejected |
|---|---|
| Client-side call to OpenRouter | Exposes a spendable API key to every visitor. Non-starter. |
| Route Handler + client `fetch` instead of Server Actions | More code, hand-written JSON contract, identical attack surface. |
| An AI SDK (Vercel AI SDK, provider SDK) | One non-streaming call to one endpoint. The dependency would exceed the code it replaces. |
| Freeform markdown from the model | Too weak a contract to render or store consistently; nothing to validate against. |
| Trusting `response_format: json_object` alone | Empirically unreliable through OpenRouter for this model — fences still appear. |
| Generate and save in one action | Leaves unwanted rows the MVP has no way to delete. |
| Normalized `sequence_steps` table | No query needs it; adds joins and migrations for zero benefit. |
| Ownership checks in application code instead of RLS | Every new query becomes a place to forget the check. RLS fails closed by default. |
| Disabling RLS during development | Explicitly forbidden in `CLAUDE.md`. |
| `getSession()` for authorization | Its embedded user object is not guaranteed revalidated. |
| Mocking the AI via Playwright network interception | Cannot intercept a server-to-server call from a Server Action. |
| Redis/Upstash rate limiting | Correct for production; disproportionate for this project's scale. |
| RAG over saved sequences / training material | Not needed to generate from parameters; deferred with stated constraints. |

## Consequences

**Good**

- The API key has exactly one reachable location, enforced by the compiler via `server-only`.
- Two independent identity checks mean neither action can be weakened by the other.
- A tampered save payload fails schema validation before it reaches Postgres, and `user_id`
  is unforgeable because it is never read from the request.
- Privacy holds at the database layer, so it survives new queries written later.
- The deterministic test path makes the default suite fast, free and repeatable, while one
  real-API spec keeps the integration honest.
- Storing the served `model` makes every saved sequence attributable after the fact.

**Costs and limits accepted**

- No streaming: the teacher waits for the full generation with no token-by-token feedback.
- No edit and no delete — a saved sequence is permanent for its owner.
- Rate limiting is per-instance and resets on cold start; it blunts a single user looping the
  billed action, it does not bound spend under scale-out.
- The preview lives only in client state: a refresh before Save loses it.
- `jsonb` storage means no SQL query can filter or aggregate *inside* a sequence without a
  migration.
- Prompt and schema are coupled — changing the returned shape means changing both, plus the
  display component, in one commit.
- Zero Data Retention is deliberately **not** enabled at OpenRouter. Training and prompt-
  publishing toggles are off, which is what governs reuse; ZDR would constrain provider
  routing. This is the first setting to revisit if the app ever handles real student data at
  scale.

**Tripwires — changes that would invalidate this ADR**

- Any `NEXT_PUBLIC_` prefix on `OPENROUTER_API_KEY`, or any client-reachable import of
  `data/openrouter.ts`.
- `OPENROUTER_TEST_MODE` appearing in a Vercel Production or Preview environment.
- A new authorization check written with `getSession()`.
- An update or delete path added to `sequences` without a matching RLS policy.
- A `'use cache'` added to a per-user read without `userId` as an explicit argument (it must
  be part of the cache key), or a `cacheTag` shared across users.
- A second Server Action that reuses an earlier action's identity check instead of making
  its own.

# Flow Architect

**An AI sequencing coach for yoga teachers.**

**Live app:** <https://flow-architect.vercel.app> · **Model:** `anthropic/claude-sonnet-4.5` via OpenRouter · **Repo:** <https://github.com/minhthudang-sys/flow-architect>

---

## What it does

A yoga teacher planning tomorrow's class sets the shape of it — duration (15–120 min),
student level, peak pose, teaching style (vinyasa / hatha / yin / restorative / power),
plus an optional theme and free-text notes. Flow Architect drafts the whole class as
structured stages:

> **Warm-up → Peak-pose prep → Main sequence → Cooldown → Savasana**, plus teaching notes.

The draft appears as a preview. Nothing is saved until the teacher says so — they can
regenerate as many times as they like, and only the version they keep is written to the
database. Saved sequences are listed on the dashboard and readable only by their owner.

![The Create screen: class parameters on the form, and the generated class below it — warm-up and peak-pose prep stages, labelled with the model that produced them and marked "Not saved" until the teacher keeps it.](docs/screenshots/create-sequence-preview.png)

*A real generation: `anthropic/claude-sonnet-4.5` sequencing a 60-minute beginner vinyasa class toward Half Moon, themed "steadiness through transition".*

## Why the AI is the point

The generation step *is* the product. Remove the model and what is left is an empty form
and a list of rows the teacher would have had to write themselves — the app would store
sequences but produce none.

What the model supplies is sequencing judgment: pacing a named peak pose across a given
number of minutes, choosing the preparatory shapes that open the body for it, ordering
them so the class builds and then safely unwinds, and adapting all of that to the level
and style asked for. That is domain reasoning over the teacher's own parameters — not a
general-purpose chat window with a yoga-flavoured greeting.

Two things keep it a *specific* AI feature rather than a chatbot:

- **A single job, with a persona.** One system prompt casts the model as an expert yoga
  teacher and sequencing coach, and constrains it to one deliverable — a complete class,
  paced to the requested duration, built toward the requested peak pose.
- **A hard output contract.** The model must return JSON in a fixed shape. That output is
  parsed and validated server-side against a Zod schema (with bounded field and array
  sizes) *before* it is rendered or persisted. Model output is never trusted as-is.

## How it works

```
Browser (Client Component)
   │  form submit — no API key, no model access
   ▼
generateSequenceAction  ── 'use server' ──────────────────────────┐
   │  1. supabase.auth.getClaims()   (its own identity check)     │
   │  2. rate limit, 10 generations / user / minute               │
   │  3. sequenceInputSchema.safeParse(input)                     │
   ▼                                                              │
data/openrouter.ts   `import 'server-only'`                       │
   │  OPENROUTER_API_KEY read here, server-side only              │
   ├──► https://openrouter.ai/api/v1/chat/completions             │
   │      anthropic/claude-sonnet-4.5                             │
   ▼                                                              │
generatedSequenceSchema.safeParse(model output)  ◄── never trusted raw
   │
   ▼  preview returned to the browser — nothing persisted yet
Browser: "Save sequence"
   │
   ▼
saveSequenceAction  ── independent security boundary ─────────────┘
   │  its OWN getClaims() call — assumes nothing from the action above
   │  re-validates input, sequence and model string from scratch
   │  user_id derived from the verified claim, NEVER from the payload
   ▼
Supabase Postgres · public.sequences
   RLS enabled · owner-scoped policies on auth.uid() · grants to `authenticated` only
```

**Stack:** Next.js (App Router, `cacheComponents`), React 19, Supabase (Auth + Postgres
with RLS), OpenRouter, Zod 4, Tailwind CSS + shadcn/ui, Playwright, deployed on Vercel.

---

## Sprint requirements

| # | Requirement | Status | Where to look |
|---|---|---|---|
| 1 | Self-chosen app with AI at its core, described in `CLAUDE.md` incl. why it is pointless without the AI | ✅ | [`CLAUDE.md`](CLAUDE.md) → *Project Rules: Flow Architect → The app* |
| 2 | Supabase auth: sign-up, sign-in, sign-out; signed-out visitors locked out even by direct URL | ✅ | [`app/auth/`](app/auth), middleware [`proxy.ts`](proxy.ts) + [`lib/supabase/proxy.ts`](lib/supabase/proxy.ts), layout guard [`app/dashboard/layout.tsx`](app/dashboard/layout.tsx), test [`tests/auth.spec.ts`](tests/auth.spec.ts) |
| 3 | Real OpenRouter LLM call, server-side only, key never `NEXT_PUBLIC_` | ✅ | [`data/openrouter.ts`](data/openrouter.ts) (`import 'server-only'`), called from [`app/dashboard/create/actions.ts`](app/dashboard/create/actions.ts). `grep -r OPENROUTER app components lib data tests` → one file, server-only |
| 4 | Persistence in Supabase with RLS on every user-data table | ✅ | [`supabase/migrations/20260902091857_create_sequences.sql`](supabase/migrations/20260902091857_create_sequences.sql) — `enable row level security`, owner-scoped `select`/`insert` policies on `auth.uid()`, `grant … to authenticated` (never `anon`) |
| 5 | Secrets only in `.env.local` (git-ignored), no service-role key anywhere client-reachable | ✅ | [`.env.example`](.env.example) (placeholders only), [`.gitignore`](.gitignore) (`.env*`). `git log --all -- .env.local` → empty. Only `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are public |
| 6 | `ai-code-reviewer` run on at least one PR before merging, report recorded | ✅ | [PR #2](https://github.com/minhthudang-sys/flow-architect/pull/2) — `ai-code-reviewer` **and** `code-reviewer` run in parallel on the same diff (21 and 5 findings). Full report, fixes and reasoned declines in [`reflection.md`](reflection.md) |
| 7 | `CLAUDE.md` contains the AI rules, incl. the model slug | ✅ | [`CLAUDE.md`](CLAUDE.md) → *AI / OpenRouter* and *Supabase / RLS* |

**Not used:** RAG / embeddings. Deliberately out of scope for this app — a sequence is
generated from parameters, not retrieved from a corpus. The design doc states exactly what
a future retrieval layer would need rather than leaving the boundary vague.

### Optional tasks completed

| Tier | Task | Where |
|---|---|---|
| Medium | **Deploy to a live Vercel URL** | <https://flow-architect.vercel.app>. All secrets live in the Vercel dashboard; Production and Preview values are marked Sensitive. Verified live: `GET /dashboard` signed-out returns a 307 to `/auth/login`, and the CSP / `X-Frame-Options` / `X-Content-Type-Options` headers are served in production |
| Medium | **Playwright tests for the AI feature** | Happy path against the **real** OpenRouter API ([`tests/sequence-generation.real.spec.ts`](tests/sequence-generation.real.spec.ts), `npm run test:real-ai`) and signed-out lockout on a protected route ([`tests/auth.spec.ts`](tests/auth.spec.ts)). Plus a cross-user privacy test ([`tests/privacy.spec.ts`](tests/privacy.spec.ts)) proving one user cannot open another's sequence by direct URL |
| Easy | **Model display** | [PR #5](https://github.com/minhthudang-sys/flow-architect/pull/5) — the model that actually served each generation (read from OpenRouter's own `body.model`, so it survives provider-side routing) is shown on the unsaved preview and the saved detail page, formatted by [`lib/format-model.ts`](lib/format-model.ts): `anthropic/claude-sonnet-4.5` → *Claude Sonnet 4.5 · Anthropic* |
| Easy | **OpenRouter privacy settings** | A deliberate decision, recorded below |

Additional hardening beyond the brief, driven by three security-scanner agents run against
the merged `master`: open-redirect fix in the OTP-confirm handler, per-user rate limiting on
the billed AI call, CSP / `X-Frame-Options` / `X-Content-Type-Options` headers, UUID
validation on the route param, and bounded sizes on every AI-generated field. Documented in
[`reflection.md`](reflection.md).

**Not attempted:** streaming responses, usage/cost indicator, user-selectable model,
agentic RAG, multimodal input, shareable public outputs.

### OpenRouter privacy decision

Reviewed at *openrouter.ai → Settings → Privacy* and settled deliberately rather than
left at whatever the account happened to hold:

| Setting | State | Why |
|---|---|---|
| Paid endpoints that train on request data | **Off** | This app pins `anthropic/claude-sonnet-4.5`, a paid endpoint — so no Flow Architect request can be used for provider training |
| Free endpoints that publish prompts | **Off** | Prompts carry the teacher's own class notes; none of it should reach a public dataset |
| Free endpoints that train on request data | On | Left as-is: it only governs `:free` model slugs, which this app never requests |
| 1% data discount in workspaces | **Off** | Not worth trading inputs and outputs for credit on a project that handles other people's notes |
| Zero Data Retention | **Not enabled** | Considered seriously, because *Additional instructions* can carry health details about a teacher's students — "one student is pregnant" is literally the field's placeholder. What actually governs reuse is the training and publishing toggles, and both are off; ZDR on top of that would restrict provider routing for a course project. This is the setting to revisit first if the app ever handled real student data at scale |

---

## Running it locally

**Prerequisites:** Node 20+, a Supabase project, an OpenRouter API key.

```bash
npm install
cp .env.example .env.local     # then fill in the three values below
npm run dev                    # http://localhost:3000
```

`.env.local` (git-ignored — never commit it):

```env
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable-or-anon-key>
OPENROUTER_API_KEY=<server-only, never NEXT_PUBLIC_>
```

Apply the database schema by running the two files in
[`supabase/migrations/`](supabase/migrations) in order against your project (SQL editor or
`supabase db push`). They create `public.sequences`, enable RLS, add the owner-scoped
policies and grants, and add the `(user_id, created_at)` index and cascade delete.

Sign-up assumes **email confirmation is disabled** in the project's Auth settings, so a new
account is usable immediately. With confirmation enabled, confirm via the emailed link
before signing in (and the E2E specs would need a pre-seeded confirmed user instead).

## Tests

```bash
npm run test          # 6 tests / 4 spec files, mocked AI — fast, free, deterministic
npm run test:real-ai  # 1 spec, real billed OpenRouter call (~46s)
npm run build         # also enforces the cacheComponents constraints `next dev` does not
npx tsc --noEmit
npm run lint
```

The default suite runs with `OPENROUTER_TEST_MODE=1`, a **server-only** environment
variable that swaps `data/openrouter.ts` for a deterministic fixture. It is set only by the
Playwright runner, is absent from `.env.example`, and is never set in Vercel Production or
Preview — there is no header, cookie or query-param path to it, so it is not a
production-reachable bypass. `npm run test:real-ai` runs on its own config with the flag
deliberately unset, so it is the only test that can catch a genuine OpenRouter integration
break — which it has.

## Repo map

```
app/dashboard/create/actions.ts   the two Server Actions (generate, save)
app/dashboard/                    dashboard, create, sequences list + detail
data/openrouter.ts                server-only OpenRouter call + response validation
data/sequences.ts                 server-only Supabase data access
lib/schemas/sequence.ts           shared Zod schemas (input + generated sequence)
lib/format-model.ts               OpenRouter slug → readable model name
lib/rate-limit.ts                 in-memory sliding window on the billed AI call
lib/supabase/                     browser / server clients + session middleware
supabase/migrations/              schema, RLS policies, grants, index
tests/                            Playwright specs (auth, generation, privacy, real-AI)
docs/superpowers/                 design spec and implementation plan
```

## Documentation

- [`docs/adr/0001-flow-architect-architecture.md`](docs/adr/0001-flow-architect-architecture.md) —
  architecture decision record: the server-only AI call, the preview-then-save flow, RLS as
  the authorization mechanism, the alternatives rejected, and the tripwires that would
  invalidate the decision.
- [`reflection.md`](reflection.md) — technical retrospective: process, the whole-branch and
  dual-agent code reviews, every finding fixed or declined with evidence, and the post-merge
  security audit.
- [`docs/superpowers/specs/2026-09-02-flow-architect-design.md`](docs/superpowers/specs/2026-09-02-flow-architect-design.md) — architecture design, decisions and rejected alternatives.
- [`docs/superpowers/plans/2026-09-02-flow-architect-mvp.md`](docs/superpowers/plans/2026-09-02-flow-architect-mvp.md) — the 9-task implementation plan.
- [`docs/references/`](docs/references) — cited external references, each with its source
  URL at the top: [Supabase RLS and table grants](docs/references/supabase-rls-and-grants.md)
  (why the migration issues an explicit `grant` alongside the policies) and
  [OpenRouter structured outputs](docs/references/openrouter-structured-outputs.md)
  (why the response is stripped of markdown fences and schema-validated rather than trusted).

Built from the [Next.js + Supabase starter](https://github.com/vercel/next.js/tree/canary/examples/with-supabase); auth flows are reused from it largely unmodified.

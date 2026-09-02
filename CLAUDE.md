# CLAUDE.md

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:

- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:

- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:

- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:

- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:

```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.

## Project Rules: Flow Architect

### The app

Flow Architect is an AI sequencing coach for yoga teachers. A teacher supplies the
class parameters — duration, student level, peak pose, teaching style, optional theme
and notes — and an LLM (via OpenRouter) drafts a complete, structured class:
warm-up → peak-pose prep → main sequence → cooldown → savasana, plus teaching notes.
The teacher previews it, regenerates as often as they like, and saves what works;
saved sequences are private to that teacher.

**Why the app is pointless without the AI:** the generation step *is* the product.
Strip it out and what remains is an empty form and a list of rows the user would have
had to write themselves — the app stores sequences but produces none. What the model
supplies is the sequencing judgment: pacing a named peak pose across a given number of
minutes, choosing the preparatory shapes that open the body for it, ordering them so
the class builds and then safely unwinds, and adapting all of that to the level and
style asked for. That is the reason a teacher opens the app at all.

### AI / OpenRouter

- Model: `anthropic/claude-sonnet-4.5` (OpenRouter slug, set in `data/openrouter.ts`).
- All LLM calls happen server-side only — never from a Client Component.
- `OPENROUTER_API_KEY` must never be prefixed `NEXT_PUBLIC_`, never imported into
  client-reachable code, and must never appear in the browser.
- Any test-only bypass flag (e.g. `OPENROUTER_TEST_MODE`) must be server-only and
  must never be set in a Production or Preview environment.
- Validate AI-generated output against a schema before persisting or rendering it —
  never trust raw model output as-is.
- Cap the size of AI-generated content in its schema (bounded string lengths, bounded
  array lengths). An authenticated user re-submitting a payload directly must never be
  able to persist unbounded data.
- A Server Action that calls an LLM and a Server Action that persists the result are
  independent security boundaries. Each must independently verify the caller's
  identity — never assume an earlier action in the same flow already checked.

### Supabase / RLS

- RLS must be enabled on every user-data table.
- Every RLS policy must be owner-scoped using `auth.uid()`.
- Users may only read their own records.
- Users may only insert records owned by themselves.
- Users may only update their own records.
- Users may only delete their own records.
- Signed-out users must not access user data.
- Never disable RLS to solve a development issue.
- RLS alone is not sufficient for a table to be reachable at all — as of a
  2026-04-28 Supabase platform change, a new table also needs an explicit
  `grant select, insert, ... to authenticated` (never `anon`), or every request
  fails with a `42501` permission error regardless of policy.
- Use `supabase.auth.getClaims()` to protect pages/data (verifies the JWT
  signature locally, no network call — the default for authorization checks).
  Use `supabase.auth.getUser()` when you need a fresh, current user record
  (makes a network call to the Auth server — e.g. after a profile update or to
  check ban status). Use `supabase.auth.getSession()` only when you
  specifically need the raw session or token itself (e.g. an `access_token` to
  pass elsewhere) — never for authorization decisions, since its embedded user
  object is not guaranteed revalidated.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

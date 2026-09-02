# Reflection: Building Flow Architect

Technical retrospective on implementing [`docs/superpowers/plans/2026-09-02-flow-architect-mvp.md`](docs/superpowers/plans/2026-09-02-flow-architect-mvp.md) — an AI yoga sequencing coach (Next.js App Router, Supabase, OpenRouter).

The app is live at <https://flow-architect.vercel.app>, running
`anthropic/claude-sonnet-4.5` through OpenRouter. What follows is what the process
caught, what it missed, and why; the requirement-by-requirement mapping with evidence
lives in [`README.md`](README.md).

## Scope: required vs optional

**Required (7/7).** Self-chosen AI-first app; Supabase auth with signed-out lockout;
a real OpenRouter call made server-side only; per-user persistence under owner-scoped
RLS; secrets confined to `.env.local` and the Vercel dashboard; `ai-code-reviewer` run
on a PR before merge; AI rules in `CLAUDE.md`. RAG was deliberately not used.

**Optional, completed:**

- *Deploy to a live Vercel URL* (Medium) — production deploy with every secret held in
  the Vercel dashboard. Verified from outside the app: signed-out `GET /dashboard`
  returns a 307 to `/auth/login`.
- *Playwright tests for the AI feature* (Medium) — the happy path against the **real**
  OpenRouter API, the signed-out lockout, and a cross-user privacy test. See
  "Playwright coverage for the AI feature" below.
- *Model display* (Easy, [PR #5](https://github.com/minhthudang-sys/flow-architect/pull/5)) — the model that served each generation was already
  read from OpenRouter's own response and stored on every row, and had been sitting
  unused in the database since the MVP. Surfacing it was a ten-line change; noticing it
  existed took reading the schema against the optional-task list.
- *OpenRouter privacy settings* (Easy) — training and prompt-publishing off, ZDR
  considered and declined with reasons. Recorded in the README rather than left as
  whatever the account defaulted to.

**Optional, not attempted:** streaming responses, usage/cost indicator, user-selectable
model, agentic RAG, multimodal input, shareable public outputs.

**Beyond the brief:** three security-scanner agents run against merged `master`
(open-redirect fix, rate limiting on the billed AI call, security headers, UUID route
validation, bounded AI-output sizes), a dual-agent review of the visual redesign, and
the starter-template cleanup below — all written up in the sections that follow.

## Process and tooling

| Phase | Skill / agent / tool | Notes |
|---|---|---|
| Design exploration | `superpowers:brainstorming` (architectural path) | Classified the request as architectural (new subsystem, not a bounded change), ran the full checklist: clarifying questions, 2–3 approaches per open decision, sectioned design presented for approval. |
| Written spec | `superpowers:brainstorming`'s output, hand-written to `docs/superpowers/specs/2026-09-02-flow-architect-design.md` | Revised twice after user review — once for security-boundary corrections (independent `getClaims()` calls, no `getSession()`, caching invariant), once for RLS SQL verified against live Supabase docs (see below). |
| Implementation plan | `superpowers:writing-plans` | 9-task plan, each task with exact file list, interfaces, full code, and a self-review pass for spec coverage and placeholder scan. |
| Infra provisioning | `vercel:marketplace` skill → `vercel integration add supabase`; Vercel CLI (`vercel link`) | Supabase project auto-provisioned via Vercel Marketplace rather than manual dashboard setup, per the skill's "provision before scaffolding" rule. |
| Current-docs verification | `supabase` skill (installed by the Marketplace plugin) + `WebFetch` against `supabase.com/docs` and `supabase.com/changelog.md` | Used to verify RLS/grants behavior and `getClaims()`/`getUser()`/`getSession()` semantics against live documentation rather than training data — caught a 2026-04-28 platform change (see Task 1). |
| Execution | `superpowers:subagent-driven-development`, in a worktree created via the native `EnterWorktree` tool | Fresh `general-purpose` subagent per task as implementer, a second fresh `general-purpose` subagent per task as independent reviewer. Model tier chosen per task per the skill's Model Selection guidance: `haiku` for fully-specified mechanical tasks (schema, DAL scaffolding), `sonnet` for tasks requiring integration judgment or touching security-sensitive code, `opus` for the final whole-branch review. |
| Cache Components diagnosis | `vercel:next-cache-components` skill | Loaded before diagnosing the final review's Critical finding (see below), to get current `cacheComponents`/`instant` semantics rather than relying on possibly-stale knowledge. |
| Finishing | `superpowers:finishing-a-development-branch` | Determined merge strategy (push branch + PR first, then local merge, so the PR carries a real diff rather than a post-hoc no-op), ran build/test verification on the merged result, cleaned up the worktree and branches. |

## Architecture

Next.js App Router. Two Server Actions (`generateSequenceAction`, `saveSequenceAction`) each independently call `supabase.auth.getClaims()` and never share trust state. A `server-only` data-access layer (`data/openrouter.ts`, `data/sequences.ts`) as plain functions, no class hierarchy. One Supabase table (`sequences`), RLS + explicit `grant ... to authenticated` as the enforcement layer, owner-scoped via `auth.uid()`. Auth (sign-up/login/logout) reused unmodified from the existing Supabase-Next.js starter template.

Design decisions and their rationale:

- **RLS + grants as the enforcement mechanism, not application-level authorization logic.** Every read/write is scoped at the Postgres layer; a bug in application code cannot leak another user's row, since the database itself won't return it. App-level `.eq('user_id', userId)` filters exist in `data/sequences.ts` as defense-in-depth, not as the primary control.
- **Two independent Server Actions, no shared trust.** `saveSequenceAction` re-derives and re-validates everything — caller identity via its own `getClaims()` call, input schema, sequence schema, model string — rather than trusting that `generateSequenceAction` already checked. Rationale: a Server Action is a directly-callable POST endpoint regardless of UI wiring; treating it as "a function the frontend happens to call" is the assumption an IDOR/CSRF-adjacent attack exploits.
- **Generate and save are separate operations; `generateSequenceAction` never writes to the database.** Chosen because the MVP has no delete operation — combining generate+save into one action would leave every unwanted regeneration as a permanent, unremovable row.
- **DAL is plain functions, not a repository/service class layer.** One table, one external API — a class hierarchy adds abstraction with no corresponding requirement.
- **View-only lifecycle (create/save/list/view, no edit/delete).** Matches stated MVP scope; also means the RLS policy set has no update/delete policy at all, since the app issues neither.
- **AI output validated as structured JSON against a shared Zod schema (`generatedSequenceSchema`), not trusted as freeform text.** Required for reliable rendering of discrete sections (warm-up, peak-pose prep, cooldown, savasana).
- **Single JSONB column for the generated sequence, not a normalized `sequence_steps` table.** No MVP requirement queries across individual poses; a normalized schema would add RLS policies, joins, and test surface unused by this version.
- **`OPENROUTER_TEST_MODE` is a server-only environment variable, absent from `.env.example`, never set in Vercel Production/Preview.** Rejected alternative: a request header/query param toggle, which would be client-triggerable in production.
- **RAG explicitly out of scope**, with the spec stating the exact requirements a future retrieval layer would need (embedding model, vector column, retrieval step) rather than leaving the boundary undefined.

## Playwright coverage for the AI feature

Two of the five spec files exercise the AI feature specifically, deliberately split by whether the AI call is mocked or real:

- **Happy path, real API — `tests/sequence-generation.real.spec.ts`** (Task 9). Signs in, submits real input (a peak pose), clicks Generate, and makes a genuine, non-mocked call through `generateSequenceAction` → `data/openrouter.ts` → the live OpenRouter API. Asserts the rendered structure — the preview title plus all five section headings (Warm-up, Peak pose prep, Main sequence, Cooldown, Savasana) — never specific wording, since model output is non-deterministic. Includes a negative assertion (`toHaveCount(0)` on the mock's known `notes` string) added during the final-review fix wave, so the test cannot silently pass against the deterministic seam if the mock/real isolation ever regresses. Runs on its own config (`npm run test:real-ai`), excluded from the default `npm run test` run since it makes a real, billed API call.
- **Signed-out lockout — `tests/auth.spec.ts`**, `'signed-out user is redirected away from /dashboard'`. Navigates directly to `/dashboard` — the entry point to the whole AI feature — with no session, and asserts the result is a redirect to `/auth/login`, never a rendered page or any data. Exercises the same middleware (`proxy.ts`/`updateSession`) and layout-level `getClaims()` check that gate every route under the AI feature, without needing to reach the AI call itself to prove the lockout holds.

Everything else touching the AI feature — form validation, generate/regenerate/save, list/detail rendering — runs mocked (`OPENROUTER_TEST_MODE=1`, in `tests/sequence-generation.spec.ts`), deliberately kept separate from the real-API path so each suite does the job the other can't: the mocked suite exercises every code path cheaply and repeatably on every run; the real test is the only one that can catch an actual OpenRouter integration break, which it did — four times, see Task 9 below.

## Task-by-task findings

**Task 1 — Database schema (RLS + grants).** Verified current Supabase behavior via `WebFetch` before writing the migration (per the `supabase` skill's "changes frequently, verify against current docs" principle) rather than relying on training data. Found a 2026-04-28 platform change: RLS alone no longer exposes a table to the Data API; an explicit `grant select, insert on ... to authenticated` is also required, or every request returns `42501` regardless of policy. Verified the resulting posture against the live database: anonymous `SELECT` → `[]`; anonymous `INSERT` → `42501` RLS violation.

**Task 3 — OpenRouter DAL.** Implementer committed code importing the `server-only` package without committing the corresponding `package.json`/`package-lock.json` change. Would have failed module resolution on any fresh `npm install`. Caught by the task reviewer diffing the actual commit content, not by the implementer's own test run (which only exercised the working tree, not what was committed).

**Task 4 — Playwright + auth setup.** Two fix rounds. All three issues were incorrect assumptions about the live app, found only by executing tests against the real Supabase project:
- `@example.com` is rejected by Supabase's signup validation (RFC 2606 reserved domain).
- Login button's accessible name is `"Login"`, not `"Log in"` — the original selector regex did not match.
- Race condition: `page.goto('/auth/login')` could execute before the async `signUp()` handler completed server-side, causing a subsequent login attempt to fail with invalid credentials.

**Task 6 — Sequences DAL + Server Actions + Create flow.** One defect: the task's own Playwright spec asserted on `/dashboard/sequences/[id]`, a page owned by Task 7 and not yet implemented — a plan-sequencing error, not an implementation defect. Implementer declined to fabricate a stub page to pass the test and escalated instead. All eight security properties specified for this task (independent `getClaims()` calls in both actions, full re-validation of input/sequence/model in `saveSequenceAction`, server-derived `user_id`, exclusive `safeParse` usage, no service-role key, `generateSequenceAction` performs no writes, "Regenerate" reuses `generateSequenceAction` rather than `saveSequenceAction`) were verified line-by-line against the diff by the task reviewer.

**Task 7 — My Sequences pages.** Next.js 16 Cache Components' Instant Navigation feature retains the previous route in the DOM (hidden via `display:none`, inside a React `Activity` boundary) after a client-side `router.push()`, rather than unmounting it. `page.getByText('Your sequence')` matched both the hidden prior route and the visible new one, violating Playwright's strict-selector mode. Fixed by scoping affected assertions to `:visible`.

**Task 9 — Real OpenRouter E2E test.** Four fix rounds, each a real billed API call:
1. OpenRouter returned the JSON response wrapped in ` ```json ... ``` ` markdown fences despite `response_format: { type: 'json_object' }` and an explicit system-prompt instruction against markdown fences. `JSON.parse` had no tolerance for this; fixed with a `stripMarkdownFences()` preprocessing step in `data/openrouter.ts`.
2. Measured real generation latency (~46s) exceeded Playwright's default 30s test timeout; raised `playwright.real.config.ts`'s `timeout` to 90s.
3. `getByRole`/`getByText('Savasana')` produced a strict-mode violation once real (non-deterministic) model output reused "Savasana" both as a heading and in body text — the deterministic mock fixture's wording had not exercised this collision. Fixed by scoping the five section-heading assertions to `getByRole('heading', ...)`.
4. A local `{ timeout: 30_000 }` override on the generate-click and visibility assertions still capped those specific calls below the newly-raised 90s global config, independent of the global fix; raised to `60_000`.

Model slug `anthropic/claude-sonnet-4.5` was confirmed valid and functioning (200 responses, billed, routed via Amazon Bedrock) across all four rounds — the pre-flagged risk (an unverified model slug) was not the actual defect in any of them.

## Final whole-branch review

Dispatched on `opus` after all 9 task-level reviews passed, per the skill's requirement that the final review run on the most capable available model. Independently re-verified every Global Constraint from the spec (no service-role-key code path via `grep`, `OPENROUTER_*` confined to `server-only`-guarded files, three independent unauthenticated-request defense layers traced end-to-end, RLS/DAL filter consistency, `getClaims()` usage confirmed via absence of `getSession()`, no `'use cache'`) rather than trusting prior task reviews' conclusions.

Findings:
- **Critical:** `npm run build` failed on the entire `/dashboard` subtree. `app/dashboard/layout.tsx` calls `cookies()` at the top level with no `Suspense` boundary and no dynamic opt-out — a build-time error under `cacheComponents: true`, not merely a dev warning. Every task's own verification loop ran `next dev` only, which does not enforce this. Fix: `export const instant = false`.
- **5 Important:** feature unreachable from the running app (post-login redirect targeted the starter template's `/protected` tutorial page; no logout control on `/dashboard`); `test:real-ai` could silently execute against the mocked seam if `reuseExistingServer` reused a leftover `OPENROUTER_TEST_MODE`-tainted dev server; `generatedSequenceSchema` had no size bounds (unbounded authenticated write via a direct `saveSequenceAction` call); `react-hook-form`/`zodResolver` validation errors were computed but never rendered (`components/ui/form.tsx`'s primitives were installed but unused); `tests/privacy.spec.ts`'s core assertion (`not.toBeVisible()`) would pass under a broken-for-everyone detail page, not only under correct RLS enforcement.
- **9 Minor:** missing server-side logging on `invalid_sequence`/`save_failed`, missing DB index on `(user_id, created_at)`, no `on delete cascade` on the `user_id` FK, dead regex alternation in `auth.spec.ts`, misleading error on missing OpenRouter `content`, unused `components/ui/form.tsx` (resolved as a side effect of the form-validation fix), a `stripMarkdownFences` regex hardening (dropping the end-anchor to tolerate trailing content after the fence), plus two items explicitly deferred (E2E test-user cleanup, pre-existing lint noise unrelated to this branch).

All fixed in one dispatch (per the skill's "one fix subagent with the complete findings list, not one fixer per finding" rule), verified via `npm run build`, `npx tsc --noEmit`, and `npm run test` (6/6), then re-reviewed in one scoped pass — all 13 actionable findings confirmed ADDRESSED, no new Critical/Important regressions.

## Observations

- Task-level `next dev`-based verification did not exercise the constraints `next build` enforces under `cacheComponents: true`. No task in the plan included a build step; this was the root cause of the Critical finding, not any individual task's implementation.
- `OPENROUTER_TEST_MODE`-gated tests validate the code paths exercised by the mock; they do not validate assumptions about OpenRouter's actual response format, latency, or content. All four Task 9 fix rounds were corrections to such assumptions, found only via real API calls.
- Task-scoped review does not imply whole-branch correctness by composition. The build failure and the UI-unreachability finding both existed throughout the task loop, undetected, because no individual task owned end-to-end deployability or feature reachability as a check — only the final whole-branch pass covered either.
- `tests/privacy.spec.ts`'s original assertion did not distinguish "privacy enforced correctly" from "page broken for all users" as failure modes with the same passing signature. The final review's re-review step required tracing the actual code path (`getSequence`'s `.eq('user_id', ...)` filter, `notFound()`'s single branch) to confirm the assertion's failure mode was tied to the real property being tested, not just its presence.

## Post-merge security audit

Three purpose-built scanner subagents were created during the original planning phase (`.claude/agents/supabase-security-scanner.md`, `nextjs-security-scanner.md`, `vercel-security-scanner.md`) but never dispatched during the 9-task implementation itself. Ran all three against the merged `master` afterward.

| Agent | Scope | Result |
|---|---|---|
| `supabase-security-scanner` | RLS coverage, policy gaps, `service_role` exposure, storage buckets, client-trusted policies | 0 Critical/High. 1 Medium: no update/delete RLS policies exist — expected, the app performs neither operation; noted as a forward-looking reminder if that changes. |
| `nextjs-security-scanner` | `NEXT_PUBLIC_` secret exposure, full DB records passed to Client Components, unprotected Server Actions/route handlers, missing ownership checks, scattered data-access logic | 0 Critical/High. 3 Medium, 3 Low (below). |
| `vercel-security-scanner` | Environment variable scoping/Sensitive marking, Deployment Protection, security headers, git history secret scan | 3 Critical (see explanation below), 1 High (unverifiable via available tooling), 2 High/Medium (missing headers), rest clean. |

**Findings and fixes:**

- **Open redirect** in `app/auth/confirm/route.ts` (Medium, `nextjs-security-scanner`) — pre-existing starter-template code, not written during this build, but present in the repo and exploitable: the OTP-confirm handler's `next` query param was passed straight into `redirect()` with no same-origin check. Fixed: reject any `next` value that isn't a relative path starting with a single `/`.
- **No rate limiting on `generateSequenceAction`** (Medium, `nextjs-security-scanner`) — any authenticated user could loop the action to run unlimited billed OpenRouter completions. Fixed: added `lib/rate-limit.ts`, an in-memory sliding-window limiter (10 calls/user/minute), explicitly documented as best-effort and non-distributed rather than overstated as a production-grade fix.
- **DAL trusts its `userId` argument with no enforced contract** (Medium, `nextjs-security-scanner`) — `getSequence`/`listSequences` accept `userId` without re-deriving it themselves; currently safe (every call site passes a verified value) but undocumented. Fixed via explicit doc comments stating the contract, rather than refactoring the DAL to call `getClaims()` internally — the latter would contradict the deliberate no-shared-helper, defense-in-depth pattern already established and reviewed earlier in this build (see Task 6 and the final whole-branch review).
- **`[id]` route param not explicitly validated** (Low, `nextjs-security-scanner`) — worked by accident via a Postgres cast error on malformed input. Fixed: explicit `z.string().uuid()` check before querying.
- **Vestigial `/login` path check** in `lib/supabase/proxy.ts` (Low, `nextjs-security-scanner`) — dead code; the real login route is `/auth/login`. Removed.
- **Missing `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options` headers** (High/Medium, `vercel-security-scanner`) — no task in the original plan added these. Fixed via `next.config.ts`'s `headers()`.
- **3 "Critical" findings on Development-scoped Supabase secrets being Non-sensitive** (`vercel-security-scanner`) — not a fixable bug: Vercel does not allow the Development scope to be marked Sensitive at all (a platform constraint needed for local `vercel env pull`), and Production/Preview were already correctly Sensitive. The scanner's underlying point stands as a design tradeoff rather than an oversight: this project uses one Supabase database across all three Vercel environments, so Development's plaintext-visible secrets do carry real weight — not something to remediate via a flag, but worth being aware of.
- **Deployment Protection status could not be verified** (High) — the scanner's MCP tools returned empty/404 for this project, and neither the scanner nor a follow-up check with the Vercel CLI could reach the setting through available tooling. Left as an open item requiring a manual dashboard check.

**Verification caught a real process gap along the way:** the first post-fix test run showed 2 failures. Root cause: Playwright's `reuseExistingServer` had attached to a dev server left running from earlier manual testing, which predated all six fixes — not a regression from the changes themselves. Killing the stale process and re-running against a fresh server passed 6/6. Confirmed the headers were actually served by starting a real `npm run start` production server and checking with `curl` directly, rather than trusting the dev-server-based test run alone.

All six code-level fixes verified: `npx tsc --noEmit` clean, `npm run build` succeeds, `npm run test` 6/6 passing, headers confirmed present via `curl` against a production server. Committed directly to `master` (`e00f29e`) as a follow-up hardening pass, not re-run through the full subagent-driven-development task loop — the fixes were small, independently verifiable, and did not touch the security-critical Server Action boundary logic itself.

## Final state

- 9/9 original plan tasks complete, each independently reviewed.
- Final whole-branch review: 15 findings (1 Critical, 5 Important, 9 Minor), fixed in one wave, scoped re-review confirmed 13/13 actionable findings ADDRESSED with no new Critical/Important breakage.
- Post-merge security audit (3 scanner agents): 6 additional code-level findings fixed and verified; 1 finding not fixable (Vercel platform constraint, explained above); 1 finding left open pending manual dashboard verification.
- Verified on the merged result (separate `npm install`, clean checkout): `npm run build` succeeds, `npx tsc --noEmit` clean, `npm run test` 6/6 passing, `npm run test:real-ai` passing against the live OpenRouter API.
- Merged to `master` via [PR #1](https://github.com/minhthudang-sys/flow-architect/pull/1); security hardening follow-up in commit `e00f29e`.

## Later phase: visual redesign, reviewed by two agents ([PR #2](https://github.com/minhthudang-sys/flow-architect/pull/2))

A separate workstream after the MVP: a visual/UX redesign replacing the stock shadcn neutral theme with a design system derived from supplied visual references (new tokens, a display serif, restyled shadcn primitives, four new components, rewritten dashboard/create/sequences pages). Verification before review was `tsc --noEmit` clean, `eslint` clean, `npm test` 6/6, plus manual screenshots of every screen in light and dark mode — i.e. everything the MVP loop would have called done.

Two review agents were dispatched against the same diff, in parallel, with the same brief:

| Agent | Findings | Unique catches |
|---|---|---|
| `code-reviewer` | 5 (1 High, 1 Medium, 3 Low) | Placeholder contrast regression (`muted-foreground/70`) — measured 2.64:1 light / 3.81:1 dark, both failing WCAG AA. |
| `ai-code-reviewer` | 21 (2 Critical, 9 Warning, 10 Suggestion) | Stale assertion in the real-AI spec; both empty states rendering the wrong glyph; `rest` keyword swallowing `restorative`; focus ring at 1.75:1 on the selected segment. |

Both independently identified the same High/Critical issue — a broken label association — and both flagged the orphaned `select.tsx`, the duplicated page-header markup, and the unbounded `listSequences` query. Neither was a superset of the other: each caught real defects the other missed, which is the argument for running both rather than picking one.

**Fixed:**

- **Segmented controls had no accessible name.** Replacing shadcn `Select` with a Radix `RadioGroup`-based `SegmentedControl` silently broke labelling: `FormControl` pairs `<label htmlFor>` with an `id` on the control, which only associates for *labelable* elements. `SelectTrigger` rendered a `<button>` (labelable); `RadioGroup.Root` renders `<div role="radiogroup">` (not). Confirmed against the Radix source, not inferred. Fixed with `aria-labelledby`, verified by `getByRole('radiogroup', { name: 'Student level' })` resolving where it previously matched nothing.
- **Two contrast failures.** Placeholders at 2.64:1; the focus ring on a checked segment at 1.75:1 against its own `primary` fill — and because Radix uses roving tabindex, the checked item is exactly where a keyboard user lands, so this was the common case rather than an edge case. Also darkened `--muted-foreground` 44% → 40%: at 44% it cleared AA by 0.02 (4.52:1) while being used at 11px.
- **A stale assertion in `tests/sequence-generation.real.spec.ts`**, still expecting a deleted `CardTitle`. `playwright.config.ts` sets `testIgnore: ['**/*.real.spec.ts']`, so the 6/6 green suite never executed this file; `npm run test:real-ai` would have failed on its first assertion.
- **Both empty states rendered the wrong glyph.** They passed `PoseGlyph text="breath"`, but an earlier fix in this same session had narrowed the `breath` keyword family to named practices (`pranayama`, `ujjayi`) — so `"breath"` matched nothing and fell through to the neutral mark. Fixed with an explicit `category` prop.
- **The `rest` family matched a bare `"rest"`**, which also matches `"restorative"` — one of the app's five teaching styles — masking the actual shape of every restorative pose.
- Restored `aria-invalid` styling dropped from `Textarea`; consolidated `.eyebrow`/`.page-title` to single definitions; typed the option lists against the Zod enums; corrected `paper-grain`'s `z-index` (a positioned element at `0` paints *above* non-positioned content, inverting the intent).

**Declined, with evidence:**

- **`export const instant = false` on the dashboard page is not redundant.** The reviewer cited the Next.js docs' statement that the highest `false` in the tree governs, and `app/dashboard/layout.tsx` already has one. Contradicted by observation: the dev log emitted the `/dashboard` warning *while* the layout flag was in place, and stopped only once the flag was added to the page.
- **`Textarea` did not lose auto-grow.** `field-sizing-content` is a Tailwind v4 utility; this project is on v3.4.1, where it generates no CSS — it was an inert class. The `aria-invalid` half of the same finding was real and was fixed.
- **No `PageHeader` component.** Both agents flagged the repeated header markup, but the four instances carry different responsibilities (hero with CTAs, two plain headers, a detail header with back-link and chips); unifying them meant either changing the approved visual hierarchy or a props-heavy component. The actual duplication — a five-utility class string — was removed via a `.page-title` class, with no visual change.
- The two agents **disagreed on `pose-glyph.tsx`**: `code-reviewer` judged the keyword classifier appropriately scoped for a stated need; `ai-code-reviewer` called it over-built at 162 lines for `aria-hidden` decoration. Kept, since line-art pose marks were an explicit product decision, but its two real bugs were fixed.

## Observations from the redesign phase

- **A green test suite certified a file the suite never ran.** `testIgnore` silently excluded the real-AI spec, so "6/6 passing" carried no information about it. Deleting a user-visible string is a repo-wide `grep` obligation, not something a passing run can attest to.
- **The whole class of defect here is invisible to the existing verification stack.** `tsc`, `eslint`, and Playwright all passed while two WCAG failures and a broken label association shipped. Contrast needed explicit computation; the labelling needed reading the Radix source to learn which element it renders. No amount of re-running the existing checks would have surfaced any of them.
- **"Styling-only" was not styling-only.** Restyling shared primitives (`Label`, `CardTitle`, `Textarea`) changed the rendering and behaviour of files that never appear in the diff — every auth form inherited an 11px uppercase grey label without being touched. A diff-scoped review is structurally blind to this; both agents caught it only by reasoning outward from the primitive to its callers.
- **Fixing a classifier without checking its call sites created a new bug.** Narrowing the `breath` keywords correctly fixed the sequence list and simultaneously broke both empty states, which passed the now-unmatched literal `"breath"`. The fix and the regression were in the same session, minutes apart.
- **Two of the reviewers' findings did not survive verification** (the `instant` claim, the `field-sizing-content` claim). Both were plausible and one cited documentation. Checking each against the source or the observed logs before acting was what separated the real findings from the confident-sounding ones.

## Observations from the review-readiness pass

- **Nothing in the loop owned the first screen.** Nine reviewed tasks, a whole-branch
  review, three security scanners and a dual-agent design review all ran while the root
  URL still served the starter template's tutorial page — and two auth redirects still
  pointed into `/protected`, a route belonging to that template. Every check was scoped
  to a diff or a route under `/dashboard`; the app's actual entry point was in no
  task's scope, so no amount of reviewing the changes could surface it.

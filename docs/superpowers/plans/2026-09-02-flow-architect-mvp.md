# Flow Architect MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Flow Architect MVP — auth (already scaffolded), a protected dashboard, a Create Sequence form that generates a structured yoga class via OpenRouter, save/view of generated sequences in Supabase, and Playwright coverage for auth, generation, persistence, and cross-user privacy.

**Architecture:** Next.js App Router, two independent Server Actions (`generateSequenceAction`, `saveSequenceAction`) each re-verifying the caller via `supabase.auth.getClaims()`, backed by a thin `server-only` DAL (`data/openrouter.ts`, `data/sequences.ts`) and one shared Zod schema module. One `sequences` table, RLS + explicit grants, owner-scoped via `auth.uid()`.

**Tech Stack:** Next.js (App Router), TypeScript, Supabase (Postgres + Auth), OpenRouter, Playwright, Vercel, Tailwind + shadcn/ui, Zod.

**Spec:** `docs/superpowers/specs/2026-09-02-flow-architect-design.md`

## Global Constraints

- No RAG in this MVP.
- All LLM calls happen server-side only; `OPENROUTER_API_KEY` is never `NEXT_PUBLIC_` and never imported into client code.
- Every user-data table has RLS **and** an explicit `grant ... to authenticated` (Supabase's 2026-04-28 platform change means RLS alone no longer exposes a table to the Data API) — no grant to `anon` at all.
- RLS policies use `to authenticated` + `(select auth.uid())` — never `auth.role()`, never a bare `auth.uid()` outside `select`.
- `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SECRET_KEY` are provisioned in this Vercel project but must never be imported into application code for this MVP.
- Both Server Actions independently call `supabase.auth.getClaims()` (never `getSession()`) and never trust a client-supplied `user_id`, sequence object, or model string without re-validating it server-side.
- No `'use cache'` on any per-user read (`app/dashboard/**`, `getSequence`, `listSequences`).
- View-only sequence lifecycle for this MVP: create, save, list, view — no edit, no delete.
- Two-step flow: `generateSequenceAction` never persists; only explicit `saveSequenceAction` does. Regenerate replaces the in-memory preview, never creates a row.
- `OPENROUTER_TEST_MODE` is server-only, set only in the Playwright test runner's environment — never in Vercel Production/Preview.

## Provisioning already done (this session, not a task)

- Repo linked to Vercel project `team-minh/flow-architect`.
- Supabase provisioned via Vercel Marketplace (project ref `vidledjnntsadvnrhawh`). `.env.local` has real `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (already match what `lib/supabase/client.ts`/`server.ts` expect — no code changes needed there) plus Postgres/service-role credentials.
- `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWT_SECRET`, `POSTGRES_PASSWORD`, `POSTGRES_URL`, `POSTGRES_URL_NON_POOLING`, `POSTGRES_PRISMA_URL` are marked **Sensitive** in Production/Preview (Development stays non-sensitive — a Vercel platform requirement for local `env pull`).
- Supabase CLI is authenticated via `npx supabase login` (human completed the browser flow themselves) — this stores a credential globally (outside any repo/worktree), so every subsequent `supabase` CLI invocation on this machine, from any directory, picks it up automatically. No `SUPABASE_ACCESS_TOKEN` export needed.

---

### Task 1: Database schema — `sequences` table, RLS, grants

**Files:**
- Create: `supabase/migrations/<timestamp>_create_sequences.sql` (timestamp assigned by the CLI, don't invent it)

**Interfaces:**
- Produces: table `public.sequences(id, user_id, duration_minutes, student_level, peak_pose, theme, teaching_style, additional_instructions, generated_sequence, model, created_at)`, readable/insertable only by its owner.

- [ ] **Step 1: Link the project**

CLI auth is already configured (global `supabase login` credential — no env var needed):

```bash
npx supabase@latest link --project-ref vidledjnntsadvnrhawh
```
Expected: `Finished supabase link.`

- [ ] **Step 2: Create the migration file (don't hand-name it)**

```bash
npx supabase@latest migration new create_sequences
```
Expected: prints the created path, e.g. `supabase/migrations/20260902120000_create_sequences.sql`.

- [ ] **Step 3: Write the migration**

Replace the generated file's contents with:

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

- [ ] **Step 4: Push the migration**

```bash
npx supabase@latest db push
```
Expected: confirms the migration was applied, no errors.

- [ ] **Step 5: Run advisors and fix anything they flag**

```bash
npx supabase@latest db advisors
```
(Requires CLI ≥ 2.81.3; if unavailable, open the Supabase Dashboard's Security Advisor for this project instead.) Expected: no new findings on `public.sequences`.

- [ ] **Step 6: Verify in the dashboard**

Open the Supabase Dashboard → Table Editor for project `vidledjnntsadvnrhawh`, confirm `sequences` exists with RLS enabled and both policies listed.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/
git commit -m "feat: add sequences table with RLS and grants"
```

---

### Task 2: Shared Zod schemas

**Files:**
- Create: `lib/schemas/sequence.ts`

**Interfaces:**
- Produces: `sequenceInputSchema`, `generatedSequenceSchema`, and types `SequenceInput`, `GeneratedSequence` — imported by Tasks 3, 4, 6, 7.

- [ ] **Step 1: Install zod**

```bash
npm install zod
```

- [ ] **Step 2: Write the schemas**

```ts
// lib/schemas/sequence.ts
import { z } from 'zod'

export const sequenceInputSchema = z.object({
  durationMinutes: z.number().int().min(15).max(120),
  studentLevel: z.enum(['beginner', 'intermediate', 'advanced']),
  peakPose: z.string().trim().min(1).max(200),
  theme: z.string().trim().max(500).optional(),
  teachingStyle: z.enum(['vinyasa', 'hatha', 'yin', 'restorative', 'power']),
  additionalInstructions: z.string().trim().max(1000).optional(),
})
export type SequenceInput = z.infer<typeof sequenceInputSchema>

export const generatedSequenceSchema = z.object({
  warmup: z.array(z.string().min(1)).min(1),
  peakPosePrep: z.array(z.string().min(1)).min(1),
  mainSequence: z.array(z.string().min(1)).min(1),
  cooldown: z.array(z.string().min(1)).min(1),
  savasana: z.string().min(1),
  notes: z.string().optional(),
})
export type GeneratedSequence = z.infer<typeof generatedSequenceSchema>
```

> `studentLevel`/`teachingStyle` enum values are a judgment call (not specified in the brief) — standard yoga terms, sanity-check against real usage before shipping.

- [ ] **Step 3: Verify with a throwaway script**

```bash
npx tsx -e "
import { sequenceInputSchema, generatedSequenceSchema } from './lib/schemas/sequence'
console.log('valid input:', sequenceInputSchema.safeParse({ durationMinutes: 60, studentLevel: 'beginner', peakPose: 'Crow', teachingStyle: 'vinyasa' }).success)
console.log('invalid input rejected:', !sequenceInputSchema.safeParse({ durationMinutes: 5, studentLevel: 'bogus', peakPose: '', teachingStyle: 'vinyasa' }).success)
console.log('invalid sequence rejected:', !generatedSequenceSchema.safeParse({ warmup: [] }).success)
"
```
(`npx tsx` needs no install — it self-fetches.) Expected: all three lines print `true`.

- [ ] **Step 4: Commit**

```bash
git add lib/schemas/sequence.ts package.json package-lock.json
git commit -m "feat: add shared sequence zod schemas"
```

---

### Task 3: OpenRouter DAL

**Files:**
- Create: `data/openrouter.ts`

**Interfaces:**
- Consumes: `SequenceInput`, `generatedSequenceSchema` from `lib/schemas/sequence.ts` (Task 2).
- Produces: `generateSequence(input: SequenceInput): Promise<{ sequence: GeneratedSequence; model: string }>` — throws on any failure (auth-check-less; the caller in Task 4 wraps this in try/catch and converts to a typed result). Consumed by Task 4's `generateSequenceAction`.

- [ ] **Step 1: Add env vars**

Append to `.env.example`:
```
OPENROUTER_API_KEY=your-openrouter-api-key
```
(`OPENROUTER_TEST_MODE` is deliberately **not** added to `.env.example` — it must only ever exist in the Playwright test runner's own env, documented in Task 5's `playwright.config.ts` instead, never as something a real deployment could accidentally pick up from a copied `.env` file.)

- [ ] **Step 2: Write the DAL**

```ts
// data/openrouter.ts
import 'server-only'
import { generatedSequenceSchema, type GeneratedSequence, type SequenceInput } from '@/lib/schemas/sequence'

const SYSTEM_PROMPT = `You are an expert yoga teacher and sequencing coach. Given class parameters, design a complete, structured yoga class.

Return ONLY a JSON object with this exact shape, no markdown fences, no commentary:
{
  "warmup": string[],
  "peakPosePrep": string[],
  "mainSequence": string[],
  "cooldown": string[],
  "savasana": string,
  "notes": string
}

Each array item is one instruction a teacher could read aloud (pose name plus a brief cue). Pace the whole sequence to fit the requested class duration and teaching style. Build logically toward the peak pose, then safely back down through the cooldown into savasana.`

function buildUserPrompt(input: SequenceInput): string {
  return `Duration: ${input.durationMinutes} minutes
Student level: ${input.studentLevel}
Peak pose: ${input.peakPose}
Teaching style: ${input.teachingStyle}
Theme: ${input.theme ?? 'none specified'}
Additional instructions: ${input.additionalInstructions ?? 'none'}`
}

const TEST_SEQUENCE: GeneratedSequence = {
  warmup: ["Child's pose, 5 breaths", 'Cat-cow, 8 rounds'],
  peakPosePrep: ['Low lunge, 5 breaths each side', 'Half split, 5 breaths each side'],
  mainSequence: ['Peak pose, 5 breaths', 'Counter pose, 5 breaths'],
  cooldown: ['Seated forward fold, 8 breaths', 'Supine twist, 5 breaths each side'],
  savasana: 'Rest in savasana for 5 minutes.',
  notes: 'Deterministic test-mode sequence — not from a real model call.',
}

export async function generateSequence(
  input: SequenceInput
): Promise<{ sequence: GeneratedSequence; model: string }> {
  if (process.env.OPENROUTER_TEST_MODE === '1') {
    return { sequence: TEST_SEQUENCE, model: 'test-mode' }
  }

  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is not set')

  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'anthropic/claude-sonnet-4.5',
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildUserPrompt(input) },
      ],
    }),
  })

  if (!response.ok) throw new Error(`OpenRouter request failed: ${response.status}`)

  const body = await response.json()
  const content = body.choices?.[0]?.message?.content
  const model: string = body.model ?? 'unknown'

  let raw: unknown
  try {
    raw = JSON.parse(stripMarkdownFences(content))
  } catch {
    throw new Error('OpenRouter response was not valid JSON')
  }

  const parsed = generatedSequenceSchema.safeParse(raw)
  if (!parsed.success) throw new Error('OpenRouter response failed schema validation')

  return { sequence: parsed.data, model }
}

// Anthropic models routed through OpenRouter (confirmed here via Amazon
// Bedrock) do not reliably honor response_format: { type: 'json_object' }
// or an explicit "no markdown fences" prompt instruction — they still
// sometimes wrap the JSON in a ```json ... ``` code fence. Strip one if
// present; otherwise return the text unchanged.
function stripMarkdownFences(text: string): string {
  const trimmed = text.trim()
  const match = trimmed.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/)
  return match ? match[1] : trimmed
}
```

> The model slug `anthropic/claude-sonnet-4.5` was confirmed live and working during Task 9 (real 200 response, routed via Amazon Bedrock, ~$0.027/call) — no change needed there. The actual real-world issue found was the markdown-fence-wrapping above, fixed by `stripMarkdownFences`.

- [ ] **Step 3: Verify test-mode path with a throwaway script**

```bash
OPENROUTER_TEST_MODE=1 npx tsx -e "
import { generateSequence } from './data/openrouter'
generateSequence({ durationMinutes: 60, studentLevel: 'beginner', peakPose: 'Crow', teachingStyle: 'vinyasa' })
  .then(r => console.log('model:', r.model, 'warmup steps:', r.sequence.warmup.length))
"
```
Expected: prints `model: test-mode warmup steps: 2` with no network call.

- [ ] **Step 4: Commit**

```bash
git add data/openrouter.ts .env.example
git commit -m "feat: add OpenRouter DAL with test-mode seam"
```

---

### Task 4: Playwright setup + auth coverage

**Files:**
- Create: `playwright.config.ts`
- Create: `tests/auth.spec.ts`
- Create: `tests/helpers/test-user.ts`
- Modify: `package.json` (scripts)

**Interfaces:**
- Produces: `uniqueTestEmail`/`signUpAndLogIn` helpers in `tests/helpers/test-user.ts` (used by Tasks 6, 7, 8, 9's specs too); `npm run test` (default, `OPENROUTER_TEST_MODE=1`) and `npm run test:real-ai` (Task 9) scripts.

- [ ] **Step 1: Install Playwright**

```bash
npm install -D @playwright/test
npx playwright install --with-deps chromium
```

- [ ] **Step 2: Config**

```ts
// playwright.config.ts
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testIgnore: ['**/*.real.spec.ts'],
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    env: { OPENROUTER_TEST_MODE: '1' },
  },
})
```

- [ ] **Step 3: Test-user helper**

```ts
// tests/helpers/test-user.ts
import type { Page } from '@playwright/test'

// `example.com` is an RFC 2606 reserved domain that this Supabase project's
// signup validation rejects outright (confirmed against the real project:
// `400 email_address_invalid`). `gmail.com` is confirmed to pass domain
// validation; the local part is unrelated to any real person's address, so
// nothing gets delivered to a real inbox even if email confirmation is ever
// re-enabled for this project.
export function uniqueTestEmail(prefix: string): string {
  return `flow-architect-e2e+${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}@gmail.com`
}

// Shared by every spec that needs a logged-in user (auth, generation,
// privacy, real-ai) so the sign-up+login flow lives in exactly one place.
// Relies on email-confirmation being disabled in this Supabase project's
// auth settings for a fresh signup to be immediately usable; if it's on,
// this needs a pre-seeded confirmed user instead.
export async function signUpAndLogIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/auth/sign-up')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByLabel('Repeat Password').fill(password)
  await page.getByRole('button', { name: /sign up/i }).click()
  // The sign-up handler is async; without waiting for it to actually land,
  // an immediate goto('/auth/login') below can race it and log in against
  // a not-yet-created account, failing with "Invalid login credentials".
  await page.waitForURL(/sign-up-success/)

  await page.goto('/auth/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  // The real login-form component's submit button reads "Login" (one word,
  // components/login-form.tsx:93) — not "Log in" or "Sign in".
  await page.getByRole('button', { name: /login/i }).click()
}
```

- [ ] **Step 4: Write `auth.spec.ts`**

```ts
// tests/auth.spec.ts
import { test, expect } from '@playwright/test'
import { signUpAndLogIn, uniqueTestEmail } from './helpers/test-user'

test('sign up shows the confirmation screen', async ({ page }) => {
  const email = uniqueTestEmail('signup')
  const password = 'Test-password-123!'

  await page.goto('/auth/sign-up')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByLabel('Repeat Password').fill(password)
  await page.getByRole('button', { name: /sign up/i }).click()
  await expect(page).toHaveURL(/sign-up-success/)
})

test('signed-out user is redirected away from /dashboard', async ({ page }) => {
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/auth\/login/)
})

test('sign in then sign out', async ({ page }) => {
  await signUpAndLogIn(page, uniqueTestEmail('signin'), 'Test-password-123!')
  await expect(page).toHaveURL(/protected|dashboard/)

  await page.getByRole('button', { name: /logout|log out/i }).click()
  await expect(page).toHaveURL(/auth\/login|^\/$/)
})
```

- [ ] **Step 5: Add scripts and run**

```json
// package.json "scripts"
"test": "OPENROUTER_TEST_MODE=1 playwright test",
"test:real-ai": "playwright test --config=playwright.real.config.ts"
```
(`playwright.real.config.ts` is created in Task 9. `npm run test:real-ai` will not resolve until then — that's expected, nothing else invokes it before Task 9.)

```bash
npm run test -- tests/auth.spec.ts
```
Expected: 3 passed (or the redirect test passes even before `/dashboard` exists, since the middleware already protects unmatched routes by rejecting unauthenticated access — confirm this before Task 5 exists; if it fails because `/dashboard` 404s instead of redirecting, that's expected until Task 5 and this assertion should be re-run then).

- [ ] **Step 6: Commit**

```bash
git add playwright.config.ts tests/ package.json package-lock.json
git commit -m "test: add Playwright setup and auth coverage"
```

---

### Task 5: Dashboard shell (protected layout)

**Files:**
- Create: `app/dashboard/layout.tsx`
- Create: `app/dashboard/page.tsx`

**Interfaces:**
- Produces: the auth recheck every nested `/dashboard/*` route inherits.

- [ ] **Step 1: Write the layout**

```tsx
// app/dashboard/layout.tsx
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getClaims()

  if (error || !data?.claims) {
    redirect('/auth/login')
  }

  return <div className="min-h-svh">{children}</div>
}
```

- [ ] **Step 2: Write the dashboard home**

```tsx
// app/dashboard/page.tsx
import Link from 'next/link'
import { Button } from '@/components/ui/button'

export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-2xl p-8 flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Flow Architect</h1>
      <div className="flex gap-3">
        <Button asChild>
          <Link href="/dashboard/create">Create Sequence</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href="/dashboard/sequences">My Sequences</Link>
        </Button>
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Update and run the auth redirect test**

Re-run `tests/auth.spec.ts`'s `'signed-out user is redirected away from /dashboard'` case now that the route exists:
```bash
npm run test -- tests/auth.spec.ts
```
Expected: all pass, including the redirect case now hitting a real page.

- [ ] **Step 4: Commit**

```bash
git add app/dashboard/layout.tsx app/dashboard/page.tsx
git commit -m "feat: add protected dashboard shell"
```

---

### Task 6: Sequences DAL + Server Actions + Create Sequence flow

**Files:**
- Create: `data/sequences.ts`
- Create: `app/dashboard/create/actions.ts`
- Create: `components/sequence-display.tsx`
- Create: `components/create-sequence-form.tsx`
- Create: `app/dashboard/create/page.tsx`
- Create: `tests/sequence-generation.spec.ts`

**Interfaces:**
- Consumes: `sequenceInputSchema`, `generatedSequenceSchema` (Task 2), `generateSequence` (Task 3).
- Produces: `saveSequence(userId, input, sequence, model): Promise<{ id: string }>`, `getSequence(userId, id)`, `listSequences(userId)` — `getSequence`/`listSequences` consumed by Task 7.

- [ ] **Step 1: Add shadcn primitives + form deps**

```bash
npx shadcn@latest add textarea select form
npm install react-hook-form @hookform/resolvers
```

- [ ] **Step 2: Sequences DAL**

```ts
// data/sequences.ts
import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { GeneratedSequence, SequenceInput } from '@/lib/schemas/sequence'

export type SequenceRow = SequenceInput & {
  id: string
  generatedSequence: GeneratedSequence
  model: string
  createdAt: string
}

export async function saveSequence(
  userId: string,
  input: SequenceInput,
  sequence: GeneratedSequence,
  model: string
): Promise<{ id: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('sequences')
    .insert({
      user_id: userId,
      duration_minutes: input.durationMinutes,
      student_level: input.studentLevel,
      peak_pose: input.peakPose,
      theme: input.theme ?? null,
      teaching_style: input.teachingStyle,
      additional_instructions: input.additionalInstructions ?? null,
      generated_sequence: sequence,
      model,
    })
    .select('id')
    .single()

  if (error || !data) throw new Error('Failed to save sequence')
  return { id: data.id }
}

function toSequenceRow(row: Record<string, unknown>): SequenceRow {
  return {
    id: row.id as string,
    durationMinutes: row.duration_minutes as number,
    studentLevel: row.student_level as SequenceInput['studentLevel'],
    peakPose: row.peak_pose as string,
    theme: (row.theme as string | null) ?? undefined,
    teachingStyle: row.teaching_style as SequenceInput['teachingStyle'],
    additionalInstructions: (row.additional_instructions as string | null) ?? undefined,
    generatedSequence: row.generated_sequence as GeneratedSequence,
    model: row.model as string,
    createdAt: row.created_at as string,
  }
}

export async function getSequence(userId: string, id: string): Promise<SequenceRow | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('sequences')
    .select('*')
    .eq('id', id)
    .eq('user_id', userId) // belt-and-suspenders on top of RLS, not a substitute for it
    .maybeSingle()

  if (error || !data) return null
  return toSequenceRow(data)
}

export async function listSequences(userId: string): Promise<SequenceRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('sequences')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error || !data) return []
  return data.map(toSequenceRow)
}
```

- [ ] **Step 3: Server Actions**

```ts
// app/dashboard/create/actions.ts
'use server'

import { createClient } from '@/lib/supabase/server'
import { sequenceInputSchema, generatedSequenceSchema, type GeneratedSequence, type SequenceInput } from '@/lib/schemas/sequence'
import { generateSequence } from '@/data/openrouter'
import { saveSequence } from '@/data/sequences'

export type ActionResult<T> =
  | ({ ok: true } & T)
  | { ok: false; error: 'unauthorized' | 'invalid_input' | 'invalid_sequence' | 'generation_failed' | 'save_failed' }

export async function generateSequenceAction(
  rawInput: unknown
): Promise<ActionResult<{ input: SequenceInput; sequence: GeneratedSequence; model: string }>> {
  const supabase = await createClient()
  const { data: claims, error: authError } = await supabase.auth.getClaims()
  if (authError || !claims) return { ok: false, error: 'unauthorized' }

  const parsedInput = sequenceInputSchema.safeParse(rawInput)
  if (!parsedInput.success) return { ok: false, error: 'invalid_input' }

  let sequence: GeneratedSequence
  let model: string
  try {
    const result = await generateSequence(parsedInput.data)
    sequence = result.sequence
    model = result.model
  } catch {
    return { ok: false, error: 'generation_failed' }
  }

  const parsedSequence = generatedSequenceSchema.safeParse(sequence)
  if (!parsedSequence.success) return { ok: false, error: 'invalid_sequence' }

  return { ok: true, input: parsedInput.data, sequence: parsedSequence.data, model }
}

export async function saveSequenceAction(
  rawInput: unknown,
  rawSequence: unknown,
  rawModel: unknown
): Promise<ActionResult<{ id: string }>> {
  const supabase = await createClient()
  const { data: claims, error: authError } = await supabase.auth.getClaims()
  if (authError || !claims) return { ok: false, error: 'unauthorized' }

  const parsedInput = sequenceInputSchema.safeParse(rawInput)
  if (!parsedInput.success) return { ok: false, error: 'invalid_input' }

  const parsedSequence = generatedSequenceSchema.safeParse(rawSequence)
  if (!parsedSequence.success) return { ok: false, error: 'invalid_sequence' }

  if (typeof rawModel !== 'string' || rawModel.trim().length === 0) {
    return { ok: false, error: 'invalid_sequence' }
  }

  const userId = claims.claims.sub as string // user_id NEVER read from the client payload

  try {
    const { id } = await saveSequence(userId, parsedInput.data, parsedSequence.data, rawModel)
    return { ok: true, id }
  } catch {
    return { ok: false, error: 'save_failed' }
  }
}
```

> `claims.claims.sub` assumes `getClaims()`'s decoded-JWT shape (`data.claims.sub` as the user id) — confirm this exact property path against the installed `@supabase/supabase-js` version's types when implementing; adjust if the SDK's actual return shape differs.

- [ ] **Step 4: Shared display component**

```tsx
// components/sequence-display.tsx
import type { GeneratedSequence } from '@/lib/schemas/sequence'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

function Section({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3 className="font-medium">{title}</h3>
      <ul className="list-disc pl-5 text-sm">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  )
}

export function SequenceDisplay({ sequence }: { sequence: GeneratedSequence }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your sequence</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Section title="Warm-up" items={sequence.warmup} />
        <Section title="Peak pose prep" items={sequence.peakPosePrep} />
        <Section title="Main sequence" items={sequence.mainSequence} />
        <Section title="Cooldown" items={sequence.cooldown} />
        <div>
          <h3 className="font-medium">Savasana</h3>
          <p className="text-sm">{sequence.savasana}</p>
        </div>
        {sequence.notes && (
          <div>
            <h3 className="font-medium">Notes</h3>
            <p className="text-sm">{sequence.notes}</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
```

- [ ] **Step 5: Create Sequence form (client)**

```tsx
// components/create-sequence-form.tsx
'use client'

import { useState } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { sequenceInputSchema, type SequenceInput, type GeneratedSequence } from '@/lib/schemas/sequence'
import { generateSequenceAction, saveSequenceAction } from '@/app/dashboard/create/actions'
import { SequenceDisplay } from '@/components/sequence-display'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useRouter } from 'next/navigation'

type Preview = { input: SequenceInput; sequence: GeneratedSequence; model: string }

export function CreateSequenceForm() {
  const router = useRouter()
  const [preview, setPreview] = useState<Preview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const form = useForm<SequenceInput>({
    resolver: zodResolver(sequenceInputSchema),
    defaultValues: { durationMinutes: 60, studentLevel: 'beginner', teachingStyle: 'vinyasa', peakPose: '' },
  })

  async function onGenerate(values: SequenceInput) {
    setPending(true)
    setError(null)
    const result = await generateSequenceAction(values)
    setPending(false)
    if (!result.ok) {
      setError(result.error === 'unauthorized' ? 'Your session expired — please sign in again.' : 'Generation failed — try again.')
      return
    }
    setPreview({ input: result.input, sequence: result.sequence, model: result.model })
  }

  async function onSave() {
    if (!preview) return
    setPending(true)
    setError(null)
    const result = await saveSequenceAction(preview.input, preview.sequence, preview.model)
    setPending(false)
    if (!result.ok) {
      setError(result.error === 'unauthorized' ? 'Your session expired — please sign in again.' : 'Save failed — try again.')
      return
    }
    router.push(`/dashboard/sequences/${result.id}`)
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={form.handleSubmit(onGenerate)} className="flex flex-col gap-4">
        <div>
          <Label htmlFor="durationMinutes">Duration (minutes)</Label>
          <Input id="durationMinutes" type="number" {...form.register('durationMinutes', { valueAsNumber: true })} />
        </div>
        <div>
          <Label htmlFor="studentLevel">Student level</Label>
          <Controller
            name="studentLevel"
            control={form.control}
            render={({ field }) => (
              <Select onValueChange={field.onChange} defaultValue={field.value}>
                <SelectTrigger id="studentLevel">
                  <SelectValue placeholder="Select level" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="beginner">Beginner</SelectItem>
                  <SelectItem value="intermediate">Intermediate</SelectItem>
                  <SelectItem value="advanced">Advanced</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </div>
        <div>
          <Label htmlFor="peakPose">Peak pose</Label>
          <Input id="peakPose" {...form.register('peakPose')} />
        </div>
        <div>
          <Label htmlFor="theme">Theme (optional)</Label>
          <Input id="theme" {...form.register('theme')} />
        </div>
        <div>
          <Label htmlFor="teachingStyle">Teaching style</Label>
          <Controller
            name="teachingStyle"
            control={form.control}
            render={({ field }) => (
              <Select onValueChange={field.onChange} defaultValue={field.value}>
                <SelectTrigger id="teachingStyle">
                  <SelectValue placeholder="Select style" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="vinyasa">Vinyasa</SelectItem>
                  <SelectItem value="hatha">Hatha</SelectItem>
                  <SelectItem value="yin">Yin</SelectItem>
                  <SelectItem value="restorative">Restorative</SelectItem>
                  <SelectItem value="power">Power</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </div>
        <div>
          <Label htmlFor="additionalInstructions">Additional instructions (optional)</Label>
          <Textarea id="additionalInstructions" {...form.register('additionalInstructions')} />
        </div>
        <Button type="submit" disabled={pending}>
          {preview ? 'Regenerate' : 'Generate sequence'}
        </Button>
      </form>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {preview && (
        <div className="flex flex-col gap-4">
          <SequenceDisplay sequence={preview.sequence} />
          <Button onClick={onSave} disabled={pending}>
            Save sequence
          </Button>
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 6: Page**

```tsx
// app/dashboard/create/page.tsx
import { CreateSequenceForm } from '@/components/create-sequence-form'

export default function CreateSequencePage() {
  return (
    <div className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-semibold mb-6">Create a sequence</h1>
      <CreateSequenceForm />
    </div>
  )
}
```

- [ ] **Step 7: Write the failing test, then make it pass**

```ts
// tests/sequence-generation.spec.ts
import { test, expect } from '@playwright/test'
import { signUpAndLogIn, uniqueTestEmail } from './helpers/test-user'

test('generate, preview, regenerate, save', async ({ page }) => {
  await signUpAndLogIn(page, uniqueTestEmail('gen'), 'Test-password-123!')
  await page.goto('/dashboard/create')

  await page.getByLabel('Peak pose').fill('Crow')
  await page.getByRole('button', { name: 'Generate sequence' }).click()

  await expect(page.getByText('Your sequence')).toBeVisible()
  await expect(page.getByText('Warm-up')).toBeVisible()

  // Regenerate replaces the preview, does not navigate or persist yet
  await page.getByRole('button', { name: 'Regenerate' }).click()
  await expect(page.getByText('Your sequence')).toBeVisible()
  await expect(page).toHaveURL(/dashboard\/create$/)

  await page.getByRole('button', { name: 'Save sequence' }).click()
  await expect(page).toHaveURL(/dashboard\/sequences\/[a-f0-9-]+$/)
  // Deliberately stops here — the detail page's rendered content is Task
  // 7's deliverable (app/dashboard/sequences/[id]/page.tsx doesn't exist
  // yet); Task 7 asserts on it in its own extension of this test.
})
```

Run: `npm run test -- tests/sequence-generation.spec.ts`
Expected: FAIL initially (route/component don't exist) → after Steps 1–6, PASS.

- [ ] **Step 8: Commit**

```bash
git add data/sequences.ts app/dashboard/create/ components/sequence-display.tsx components/create-sequence-form.tsx tests/sequence-generation.spec.ts package.json package-lock.json components.json components/ui/
git commit -m "feat: add generate/preview/save sequence flow"
```

---

### Task 7: My Sequences list + view pages

**Files:**
- Create: `app/dashboard/sequences/page.tsx`
- Create: `app/dashboard/sequences/[id]/page.tsx`
- Modify: `tests/sequence-generation.spec.ts` (extend, don't duplicate)

**Interfaces:**
- Consumes: `listSequences`, `getSequence` (Task 6).

- [ ] **Step 1: List page**

```tsx
// app/dashboard/sequences/page.tsx
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { listSequences } from '@/data/sequences'

export default async function SequencesPage() {
  const supabase = await createClient()
  const { data: claims, error } = await supabase.auth.getClaims()
  if (error || !claims) redirect('/auth/login')

  const sequences = await listSequences(claims.claims.sub as string)

  return (
    <div className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-semibold mb-6">My Sequences</h1>
      {sequences.length === 0 && <p className="text-sm text-muted-foreground">No sequences yet.</p>}
      <ul className="flex flex-col gap-2">
        {sequences.map((s) => (
          <li key={s.id}>
            <Link href={`/dashboard/sequences/${s.id}`} className="underline">
              {s.peakPose} — {s.durationMinutes} min ({new Date(s.createdAt).toLocaleDateString()})
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
```

- [ ] **Step 2: View page**

```tsx
// app/dashboard/sequences/[id]/page.tsx
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getSequence } from '@/data/sequences'
import { SequenceDisplay } from '@/components/sequence-display'

export default async function SequencePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: claims, error } = await supabase.auth.getClaims()
  if (error || !claims) redirect('/auth/login')

  const sequence = await getSequence(claims.claims.sub as string, id)
  if (!sequence) notFound() // also the non-owner case — RLS returns no row either way

  return (
    <div className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-semibold mb-6">{sequence.peakPose}</h1>
      <SequenceDisplay sequence={sequence.generatedSequence} />
    </div>
  )
}
```

- [ ] **Step 3: Extend the existing spec to cover the detail and list pages**

Add to `tests/sequence-generation.spec.ts`, appended to the existing `'generate, preview, regenerate, save'` test right after the save/URL-match assertion (the browser is already sitting on `/dashboard/sequences/[id]` at this point — Task 6's test deliberately stopped there since this page didn't exist yet):

```ts
  // This page is this task's deliverable — Task 6's test stopped short of
  // asserting its content since it didn't exist yet.
  //
  // Scoped to :visible: the Save click above navigated here via router.push
  // (client-side), and Next.js 16's Cache Components / Instant Navigation
  // keeps the PREVIOUS route (/dashboard/create, whose own preview also
  // renders "Your sequence"/"Warm-up") mounted-but-hidden in the DOM rather
  // than unmounting it — real, intentional framework behavior, not a bug.
  // getByText() alone would match both the hidden old preview and the
  // visible new page and fail Playwright's strict mode; :visible resolves
  // the ambiguity to the one instance actually on screen.
  await expect(page.getByText('Your sequence').and(page.locator(':visible'))).toBeVisible()
  await expect(page.getByText('Warm-up').and(page.locator(':visible'))).toBeVisible()

  // page.goto() below is a hard navigation (full document replace), so no
  // stale hidden-route content survives it — no :visible scoping needed here.
  await page.goto('/dashboard/sequences')
  await expect(page.getByText('Crow', { exact: false })).toBeVisible()
```

Run: `npm run test -- tests/sequence-generation.spec.ts`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add app/dashboard/sequences/ tests/sequence-generation.spec.ts
git commit -m "feat: add My Sequences list and view pages"
```

---

### Task 8: Cross-user privacy test

**Files:**
- Create: `tests/privacy.spec.ts`

**Interfaces:**
- Consumes: `uniqueTestEmail` (Task 4), the generate/save flow (Task 6).

- [ ] **Step 1: Write the test**

```ts
// tests/privacy.spec.ts
import { test, expect } from '@playwright/test'
import { signUpAndLogIn, uniqueTestEmail } from './helpers/test-user'

test('a user cannot view another user\'s sequence by direct URL', async ({ browser }) => {
  const password = 'Test-password-123!'

  // User A: sign up, create and save a sequence
  const ctxA = await browser.newContext()
  const pageA = await ctxA.newPage()
  await signUpAndLogIn(pageA, uniqueTestEmail('privacy-a'), password)

  await pageA.goto('/dashboard/create')
  await pageA.getByLabel('Peak pose').fill('Wheel')
  await pageA.getByRole('button', { name: 'Generate sequence' }).click()
  await pageA.getByRole('button', { name: 'Save sequence' }).click()
  await expect(pageA).toHaveURL(/dashboard\/sequences\/([a-f0-9-]+)$/)
  const sequenceUrl = pageA.url()
  await ctxA.close()

  // User B: sign up, then try the direct URL
  const ctxB = await browser.newContext()
  const pageB = await ctxB.newPage()
  await signUpAndLogIn(pageB, uniqueTestEmail('privacy-b'), password)

  await pageB.goto(sequenceUrl)
  await expect(pageB.getByText('Wheel')).not.toBeVisible()
  await ctxB.close()
})
```

- [ ] **Step 2: Run**

```bash
npm run test -- tests/privacy.spec.ts
```
Expected: PASS (RLS returns no row for User B → `notFound()` → 404 page, no "Wheel" text visible).

- [ ] **Step 3: Commit**

```bash
git add tests/privacy.spec.ts
git commit -m "test: add cross-user privacy coverage"
```

---

### Task 9: Real OpenRouter E2E test

**Files:**
- Create: `playwright.real.config.ts`
- Create: `tests/sequence-generation.real.spec.ts`

**Interfaces:**
- Consumes: the generate/save flow (Task 6), a real `OPENROUTER_API_KEY`.

- [ ] **Step 1: Real-mode config (no `OPENROUTER_TEST_MODE`)**

```ts
// playwright.real.config.ts
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testMatch: ['**/*.real.spec.ts'],
  fullyParallel: false,
  reporter: 'list',
  // Real generation measured at ~46s; Playwright's default 30s per-test
  // timeout isn't enough for a genuine (non-mocked) OpenRouter call plus
  // sign-up/login/navigation overhead. Generous headroom over the measured
  // real-world latency, not a magic number.
  timeout: 90_000,
  use: { baseURL: 'http://localhost:3000', trace: 'on-first-retry' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    // deliberately no OPENROUTER_TEST_MODE — this hits the real API
  },
})
```

- [ ] **Step 2: The test**

```ts
// tests/sequence-generation.real.spec.ts
import { test, expect } from '@playwright/test'
import { signUpAndLogIn, uniqueTestEmail } from './helpers/test-user'

test('real OpenRouter integration produces a renderable sequence', async ({ page }) => {
  await signUpAndLogIn(page, uniqueTestEmail('real-ai'), 'Test-password-123!')

  await page.goto('/dashboard/create')
  await page.getByLabel('Peak pose').fill('Crow')
  // Local timeouts below (not the 90s test-level budget, which they'd
  // otherwise override down to) sized for measured real generation latency
  // (observed 32.5s-46s+ end to end across real runs) with headroom.
  await page.getByRole('button', { name: 'Generate sequence' }).click({ timeout: 60_000 })

  // Real model call — assert the visible structure, not exact wording.
  // Successful rendering here already implies server-side Zod validation passed.
  await expect(page.getByText('Your sequence')).toBeVisible({ timeout: 60_000 })
  // Scoped to role: heading, not getByText. These five are real <h3>
  // section headings (components/sequence-display.tsx's Section component)
  // — real (non-mocked) model prose can plausibly reuse the same word in a
  // sentence (confirmed: "Savasana" appeared both as the heading and mid-
  // sentence in real output, e.g. "Rest in Savasana for 5-7 minutes..."),
  // which getByText would match ambiguously. getByRole('heading', ...)
  // matches only the heading element itself. "Your sequence" above is a
  // CardTitle (a styled <div>, not a semantic heading), so it stays as
  // getByText — no equivalent ambiguity risk observed across three real runs.
  await expect(page.getByRole('heading', { name: 'Warm-up' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Peak pose prep' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Main sequence' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Cooldown' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Savasana' })).toBeVisible()
})
```

- [ ] **Step 3: Run (requires a real `OPENROUTER_API_KEY` in the environment)**

```bash
npm run test:real-ai
```
Expected: PASS. This does not run in the default `npm run test` and should not run on every push — invoke it deliberately (e.g. a separate, manually-triggered CI job).

- [ ] **Step 4: Commit**

```bash
git add playwright.real.config.ts tests/sequence-generation.real.spec.ts package.json
git commit -m "test: add real-OpenRouter E2E test, excluded from default run"
```

---

## Spec coverage check

- Sign up/in/out, protected dashboard → Task 4, 5.
- Create Sequence form, server-side OpenRouter generation → Task 3, 6.
- Display generated sequence, save to Supabase → Task 6.
- My Sequences page, view saved sequence → Task 7.
- Playwright: auth, AI generation, persistence, cross-user privacy → Task 4, 6, 8, 9.
- RLS + owner-scoping, no service-role key, key never client-side, no `'use cache'` on per-user reads, two independent re-verifying Server Actions → Task 1, 3, 5, 6 (Global Constraints apply throughout).
- RAG → explicitly out of scope; no task touches it.

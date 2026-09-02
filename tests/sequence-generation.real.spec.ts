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
  await expect(page.getByText('Deterministic test-mode sequence')).toHaveCount(0)
})

import { test, expect } from '@playwright/test'
import { signUpAndLogIn, uniqueTestEmail } from './helpers/test-user'

test('generate, preview, regenerate, save', async ({ page }) => {
  await signUpAndLogIn(page, uniqueTestEmail('gen'), 'Test-password-123!')
  await page.goto('/dashboard/create')

  await page.getByLabel('Peak pose').fill('Crow')
  await page.getByRole('button', { name: 'Generate sequence' }).click()

  await expect(page.getByRole('heading', { name: 'Preview' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Warm-up' })).toBeVisible()
  // Which model produced the preview is shown alongside it. Under
  // OPENROUTER_TEST_MODE the DAL reports `test-mode`, so this asserts the
  // formatted slug renders, not which model happens to be configured.
  await expect(page.getByText('Test Mode')).toBeVisible()

  // Regenerate replaces the preview, does not navigate or persist yet
  await page.getByRole('button', { name: 'Regenerate' }).click()
  await expect(page.getByRole('heading', { name: 'Preview' })).toBeVisible()
  await expect(page).toHaveURL(/dashboard\/create$/)

  await page.getByRole('button', { name: 'Save sequence' }).click()
  await expect(page).toHaveURL(/dashboard\/sequences\/[a-f0-9-]+$/)

  // This page is this task's deliverable — Task 6's test stopped short of
  // asserting its content since it didn't exist yet.
  //
  // Scoped to :visible: the Save click above navigated here via router.push
  // (client-side), and Next.js 16's Cache Components / Instant Navigation
  // keeps the PREVIOUS route (/dashboard/create, whose own preview also
  // renders a "Warm-up" stage heading) mounted-but-hidden in the DOM rather
  // than unmounting it — real, intentional framework behavior, not a bug.
  // A bare locator would match both the hidden old preview and the visible
  // new page and fail Playwright's strict mode; :visible resolves the
  // ambiguity to the one instance actually on screen.
  await expect(page.getByRole('heading', { name: 'Crow' })).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Warm-up' }).and(page.locator(':visible'))
  ).toBeVisible()

  // page.goto() below is a hard navigation (full document replace), so no
  // stale hidden-route content survives it — no :visible scoping needed here.
  await page.goto('/dashboard/sequences')
  await expect(page.getByText('Crow', { exact: false })).toBeVisible()
})

test('shows a validation error when Peak pose is left empty', async ({ page }) => {
  await signUpAndLogIn(page, uniqueTestEmail('validation'), 'Test-password-123!')
  await page.goto('/dashboard/create')

  // Peak pose defaults to empty — click Generate without filling it.
  await page.getByRole('button', { name: 'Generate sequence' }).click()

  await expect(page.locator('[data-slot="form-message"]')).toBeVisible()
  // Blocked client-side by zodResolver: no navigation, no generated preview.
  await expect(page).toHaveURL(/dashboard\/create$/)
  await expect(page.getByRole('heading', { name: 'Preview' })).not.toBeVisible()
})

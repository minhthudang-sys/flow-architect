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

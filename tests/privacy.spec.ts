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

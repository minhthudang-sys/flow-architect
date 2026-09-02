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
  // Prove the page actually renders real content for the owner — otherwise
  // a totally broken detail page would also make the negative assertion
  // below pass for the wrong reason. Scoped to the heading role: plain
  // getByText('Wheel') also matches Next.js's route-announcer element
  // (client-side navigation landed here via router.push), which repeats
  // the page title text and causes a strict-mode violation.
  await expect(pageA.getByRole('heading', { name: 'Wheel' })).toBeVisible()
  await ctxA.close()

  // User B: sign up, then try the direct URL
  const ctxB = await browser.newContext()
  const pageB = await ctxB.newPage()
  await signUpAndLogIn(pageB, uniqueTestEmail('privacy-b'), password)

  await pageB.goto(sequenceUrl)
  // Confirm B actually landed on the real sequence URL (not redirected
  // elsewhere) and reached Next.js's default not-found state there, rather
  // than some other broken/empty page that also happens not to say "Wheel".
  await expect(pageB).toHaveURL(sequenceUrl)
  await expect(pageB.getByText('This page could not be found.')).toBeVisible()
  await ctxB.close()
})

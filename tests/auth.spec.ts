import { test, expect } from '@playwright/test'
import { signUpAndLogIn, uniqueTestEmail } from './helpers/test-user'

test('sign up shows the confirmation screen', async ({ page }) => {
  const email = uniqueTestEmail('signup')
  const password = 'Test-password-123!'

  await page.goto('/auth/sign-up')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByLabel('Repeat Password').fill(password)
  await page.getByRole('button', { name: /create account/i }).click()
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
  await expect(page).toHaveURL(/\/auth\/login$/)
})

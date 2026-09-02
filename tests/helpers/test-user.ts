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

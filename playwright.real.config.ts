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

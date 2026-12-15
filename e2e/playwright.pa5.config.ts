import { defineConfig, devices } from '@playwright/test';

/**
 * Execution of the test cases of PA5 (docs/test/TestCases_PetCarePlatform.xlsx) on Chromium.
 * Every test starts its own server with a fresh database (see pa5/harness.ts), so there is no shared webServer.
 * Build the frontend first (cd frontend && npm run build), then: npx playwright test -c playwright.pa5.config.ts
 */
export default defineConfig({
  testDir: './pa5',
  timeout: 90_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: [['line'], ['json', { outputFile: 'results/pa5/results.json' }]],
  outputDir: 'results/pa5/artifacts',
  // reducedMotion: the interface has a drifting sky and floating icons. With four headless browsers in parallel (no GPU) those animations
  // take so much CPU that logins time out, so the tests run as a user who asked for less motion (the interface then shows a still sky).
  use: { ...devices['Desktop Chrome'], locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', screenshot: 'only-on-failure', reducedMotion: 'reduce' },
});

import { defineConfig, devices } from '@playwright/test';

/** Records the demonstration scenario (demo/demo.spec.ts) as a video: the backup if the live demonstration fails. */
export default defineConfig({
  testDir: './demo',
  timeout: 600_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: 'line',
  outputDir: 'results/demo-video',
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 720 },
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    video: { mode: 'on', size: { width: 1280, height: 720 } },
    launchOptions: { slowMo: 350, args: ['--lang=vi-VN'] },
  },
});

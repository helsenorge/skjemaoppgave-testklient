import { defineConfig } from '@playwright/test';

// Playwright counts page creation and navigation against each test's timeout.
// On local Windows machines a cold Chromium start can use most of that budget.
const localWindows = process.platform === 'win32' && !process.env.CI;

export default defineConfig({
  testDir: './tests/ui',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: 2,
  timeout: localWindows ? 60_000 : 30_000,
  globalTimeout: localWindows ? 600_000 : 180_000,
  reporter: 'list',
  outputDir: 'test-results/browser',
  use: {
    browserName: 'chromium',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    launchOptions: process.env.PLAYWRIGHT_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE } : {},
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
});

import { defineConfig } from '@playwright/test';
import shared from './playwright.config.js';

// Run the same user journeys with a fresh, isolated Kestrel process per test.
export default defineConfig({
  ...shared,
  metadata: { backend: 'dotnet' },
  outputDir: 'test-results/dotnet-browser',
  globalTimeout: Math.max(shared.globalTimeout, 300_000),
});

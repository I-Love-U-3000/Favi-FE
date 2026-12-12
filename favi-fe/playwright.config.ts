import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  retries: 0,
  timeout: 120_000,
  globalTimeout: 420_000,
  expect: { timeout: 20_000 },
  use: {
    channel: 'msedge',
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:3000',
    actionTimeout: 20_000,
    navigationTimeout: 45_000,
    // Credentials are entered in the UI; keep recordings disabled.
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
});

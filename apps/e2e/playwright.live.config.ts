// The live Radical Forge run in Studio (live/forge.live.spec.ts), started by
// apps/bench/forge-live with a real model: one run at a time, no retries,
// the e2e suite's servers (Studio's and the Hub's web builds).
import { defineConfig } from '@playwright/test'
import base, { STUDIO_PORT } from './playwright.config'

export default defineConfig({
  ...base,
  testDir: './live',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 120 * 60_000,
  projects: [{ name: 'live', testDir: './live', use: { ...base.use, baseURL: `http://localhost:${STUDIO_PORT}` } }],
})

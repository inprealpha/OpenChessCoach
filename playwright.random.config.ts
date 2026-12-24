import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

// A Player who presses anything, in an order that a seed fixes. A config of its own, because what it
// finds depends on timing: it is for looking, not for deciding whether a PR may merge.
//   npm run test:random                9 walks, about 3 minutes
//   SEEDS=20-40 npm run test:random    others, or one again: SEEDS=7
export default defineConfig({
  ...base,
  testDir: 'e2e/random',
  timeout: 300_000,
  reporter: 'list',
  use: { ...base.use, trace: 'off', actionTimeout: 1_200 },
});

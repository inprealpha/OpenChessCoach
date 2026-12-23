import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config.ts';

// The journeys in the other two browser engines: WebKit, which every iPhone browser uses, and Firefox.
// A config of its own, so `npm run test:journeys` needs only Chromium.
//   npx playwright install webkit firefox
//   npm run test:browsers                                                  the main journeys, tagged @browsers
//   npx playwright test -c playwright.browsers.config.ts --project=safari  every journey in one engine
const desktop = { viewport: { width: 1200, height: 900 } };

export default defineConfig({
  ...base,
  // Both are slower than Chromium, above all at the Engine's work.
  timeout: 180_000,
  expect: { timeout: 40_000 },
  use: { trace: base.use?.trace, screenshot: base.use?.screenshot },
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 15'] }, grep: /@browsers/ },
    { name: 'safari', use: { ...devices['Desktop Safari'], ...desktop } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], ...desktop } },
  ],
});

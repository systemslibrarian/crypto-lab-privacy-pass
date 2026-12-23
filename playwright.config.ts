import { fileURLToPath } from 'node:url'
import { defineConfig } from '@playwright/test'

// The specs are split into projects for one reason: the verdict-coverage rules judge what
// claims.spec.ts executed, so they have to run after it, and Playwright's only ordering guarantee
// between files is `dependencies:`. e2e/claims.spec.ts is the project the coverage project depends
// on; a11y and challenge (the Python Challenge) are independent of both.
//
// A dependency project also runs its complete file list even when the command line names a single
// file, which is what keeps the `verdict-coverage` CI job honest: `npx playwright test
// e2e/verdicts.spec.ts` still runs claims.spec first, so the coverage rules still have a run to
// judge. Without that the job would read an empty observation sink, and an empty sink must never
// look like a clean one.
export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Several tests scan the whole page again and again. The Challenge panel makes each scan slower, and
  // on a busy machine the default limit of 30 seconds was too short. No check is different.
  timeout: 90_000,
  reporter: 'list',
  globalSetup: fileURLToPath(new URL('./e2e/global-setup.ts', import.meta.url)),
  use: { baseURL: 'http://localhost:4684/crypto-lab-privacy-pass/', colorScheme: 'dark' },
  projects: [
    { name: 'a11y', testMatch: /a11y\.spec\.ts$/ },
    { name: 'challenge', testMatch: /challenge\.spec\.ts$/ },
    { name: 'claims', testMatch: /claims\.spec\.ts$/ },
    { name: 'verdict-coverage', testMatch: /verdicts\.spec\.ts$/, dependencies: ['claims'] },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4684 --strictPort',
    url: 'http://localhost:4684/crypto-lab-privacy-pass/',
    reuseExistingServer: !process.env.CI,
  },
})

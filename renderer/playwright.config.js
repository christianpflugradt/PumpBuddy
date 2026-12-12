'use strict'
const path = require('node:path')
const { defineConfig, devices } = require('@playwright/test')

process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.resolve(
  __dirname,
  '..',
  '.cache',
  'playwright',
)

const slowMoMs = Number.parseInt(process.env.PW_SLOWMO ?? '', 10)
const launchOptions =
  Number.isFinite(slowMoMs) && slowMoMs > 0 ? { slowMo: slowMoMs } : undefined
const playwrightPort = process.env.PLAYWRIGHT_PORT ?? '41733'
const playwrightBaseUrl = `http://localhost:${playwrightPort}`
const previewStarted = process.env.PLAYWRIGHT_PREVIEW_STARTED === '1'
const isCi = Boolean(process.env.CI)

module.exports = defineConfig({
  testDir: './ui-smoke',
  timeout: 45 * 1000,
  retries: isCi ? 1 : 0,
  fullyParallel: false,
  workers: isCi ? 1 : undefined,
  reporter: 'list',
  expect: {
    timeout: 10 * 1000,
  },
  use: {
    headless: true,
    baseURL: playwrightBaseUrl,
    trace: 'on-first-retry',
    actionTimeout: 12 * 1000,
    navigationTimeout: 20 * 1000,
    launchOptions,
  },
  webServer: previewStarted
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${playwrightPort}`,
        url: playwrightBaseUrl,
        reuseExistingServer: false,
        timeout: 240 * 1000,
      },
  testMatch: ['**/*.spec.*'],
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    // Keep local quality feedback deterministic; CI remains the cross-browser gate.
    ...(isCi
      ? [
          {
            name: 'firefox',
            use: {
              ...devices['Desktop Firefox'],
              launchOptions: {
                ...launchOptions,
                firefoxUserPrefs: {
                  'ui.prefersReducedMotion': 1,
                },
              },
            },
            retries: 2,
          },
          {
            name: 'webkit',
            use: { ...devices['Desktop Safari'] },
            retries: 2,
          },
        ]
      : []),
  ],
})

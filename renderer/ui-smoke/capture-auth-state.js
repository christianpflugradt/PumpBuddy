'use strict'
const { chromium } = require('@playwright/test')
const { use } = require('../playwright.config.js')

const testLogin = 'main'

async function captureAuthState() {
  const browser = await chromium.launch()
  const context = await browser.newContext()
  const page = await context.newPage()
  // Go through the login UI
  await page.goto(`${use.baseURL}/login`)
  await page.fill('input#login', testLogin)
  await page.fill('input#password', 'test-api-key')
  await page.click('button, [type=submit]')
  // Wait for something that only exists after login
  await page.waitForURL('**/workout/start', { timeout: 10_000 }) // or tweak selector for your UI
  await context.storageState({ path: 'auth.json' })
  await browser.close()
}

captureAuthState().catch((error) => {
  process.stderr.write(`${error}
`)
  process.exitCode = 1
})

'use strict'
const { test, expect } = require('@playwright/test')

const json = (route, status, body) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  })

// @verifies REQ-1129
// @verifies REQ-1131
test('UI smoke Strava > store credentials, connect through the callback and disconnect', async ({
  page,
  baseURL,
}) => {
  let isLoggedIn = false
  let settings = {
    has_client_secret: false,
    connected: false,
    sharing: {
      auto_share: false,
      include_gym_name: true,
      share_exercises: false,
    },
    callback_domain: 'localhost',
  }
  let submittedSecret = null

  await page.route('**/auth/session', (route) =>
    isLoggedIn
      ? json(route, 200, { user: { name: 'Dev User' } })
      : json(route, 401, {}),
  )
  await page.route('**/auth/login', (route) => {
    isLoggedIn = true
    return json(route, 200, {})
  })
  await page.route('**/api/training-plans', (route) => json(route, 200, []))
  await page.route('**/api/gyms', (route) => json(route, 200, []))
  await page.route('**/api/active-workout', (route) =>
    json(route, 404, { message: 'No active workout' }),
  )
  await page.route('**/api/strava/settings', (route) => {
    const method = route.request().method()
    if (method === 'PUT') {
      const body = route.request().postDataJSON()
      submittedSecret = body.client_secret ?? null
      settings = {
        ...settings,
        client_id: body.client_id ?? settings.client_id,
        has_client_secret: true,
      }
    } else if (method === 'DELETE') {
      settings = {
        has_client_secret: false,
        connected: false,
        sharing: settings.sharing,
        callback_domain: 'localhost',
      }
      return route.fulfill({ status: 204 })
    }
    return json(route, 200, settings)
  })
  await page.route('**/api/strava/authorization', (route) =>
    json(route, 200, {
      authorize_url: 'https://www.strava.com/oauth/authorize?state=smoke',
    }),
  )
  await page.route('https://www.strava.com/oauth/authorize**', (route) => {
    settings = {
      ...settings,
      connected: true,
      athlete_name: 'Ada Lovelace',
    }
    // WebKit cannot fulfill a route with a redirect status, so redirect from the page.
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<meta http-equiv="refresh" content="0;url=${baseURL}/?strava=connected">`,
    })
  })

  await page.goto('/')
  await page.getByLabel('Login').fill('main')
  await page.getByLabel('Password', { exact: true }).fill('test-api-key')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('button', { name: 'Open navigation menu' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()

  const strava = page.locator('pb-strava-settings')
  await expect(strava.locator('.settings-strava-callback-domain')).toHaveText(
    'localhost',
  )
  await expect(
    strava.getByRole('button', { name: 'Connect Strava', exact: true }),
  ).toBeDisabled()

  await strava.getByRole('button', { name: 'Edit' }).click()
  await strava.getByLabel('Client ID').fill('12345')
  const secret = strava.getByLabel('Client secret', { exact: true })
  await secret.fill('synthetic-secret')
  await expect(secret).toHaveAttribute('type', 'password')
  await strava.getByRole('button', { name: 'Show client secret' }).click()
  await expect(secret).toHaveAttribute('type', 'text')
  await strava.getByRole('button', { name: 'Save' }).click()

  expect(submittedSecret).toBe('synthetic-secret')
  await expect(strava).toContainText('Client secret stored')
  await expect(strava).not.toContainText('synthetic-secret')

  await strava
    .getByRole('button', { name: 'Connect Strava', exact: true })
    .click()

  await expect(strava).toContainText('Strava connected.')
  await expect(strava).toContainText('Connected as Ada Lovelace')
  expect(new URL(page.url()).search).toBe('')

  await strava.getByRole('button', { name: 'Disconnect Strava' }).click()
  await expect(strava).toContainText('Not connected')
  await expect(strava).not.toContainText('Ada Lovelace')
})

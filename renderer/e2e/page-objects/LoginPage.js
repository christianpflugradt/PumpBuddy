'use strict'

class LoginPage {
  /**
   * @param {import('@playwright/test').Page} page
   */
  constructor(page) {
    this.page = page
  }

  async goto() {
    await this.page.goto('/')
  }

  async enterApiKeyAndContinue(apiKey) {
    await this.page.getByLabel(/access key/iu).fill(apiKey)
    await this.page
      .getByRole('button', { name: /continue|submit|sign in|weiter|next/iu })
      .click()
  }

  async expectGymPlanSelectVisible() {
    await this.page
      .getByRole('region', {
        name: /gym.*plan.*auswahl|gym.*selection|plan.*selection/iu,
      })
      .isVisible()
  }
}

exports.LoginPage = LoginPage

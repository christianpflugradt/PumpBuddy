'use strict'

class WorkoutStepPage {
  /**
   * @param {import('@playwright/test').Page} page
   */
  constructor(page) {
    this.page = page
  }

  async selectOption(station, variant) {
    if (station) {
      await this.page.getByLabel(/station/iu).selectOption({ label: station })
    }
    if (variant) {
      await this.page
        .getByLabel(/variant|exercise option/iu)
        .selectOption({ label: variant })
    }
  }

  async fillSet({ reps, load, seconds }) {
    if (typeof reps === 'number') {
      await this.page.getByLabel(/reps|repetitions/iu).fill(`${reps}`)
    }
    if (typeof load === 'number') {
      await this.page.getByLabel(/load|weight/iu).fill(`${load}`)
    }
    if (typeof seconds === 'number') {
      await this.page.getByLabel(/seconds|duration|timer/iu).fill(`${seconds}`)
    }
  }

  async confirmSet() {
    await this.page
      .getByRole('button', { name: /confirm.*set|fertig|absenden/iu })
      .click()
  }

  async getSetHistoryText() {
    return await this.page
      .getByRole('region', { name: /set history|verlauf/iu })
      .innerText()
  }

  async isProgressBarComplete() {
    const value = await this.page
      .getByRole('progressbar')
      .getAttribute('aria-valuenow')
    return value === '100'
  }
}

exports.WorkoutStepPage = WorkoutStepPage

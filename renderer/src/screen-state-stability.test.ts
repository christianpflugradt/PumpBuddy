import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const script = path.resolve('scripts/check-screen-state-stability.mjs')
const editor = 'pb-configurator-fixture-editor-screen.ts'

const violations = (file: string, problem: string) =>
  `Screen state violations:\n- ${file}: ${problem}\n`

const runCheck = (root: string, editorSource = '') => {
  const renderer = mkdtempSync(path.join(tmpdir(), 'screen-state-'))
  try {
    mkdirSync(path.join(renderer, 'scripts'))
    mkdirSync(path.join(renderer, 'src'))
    const copied = path.join(renderer, 'scripts', path.basename(script))
    copyFileSync(script, copied)
    writeFileSync(path.join(renderer, 'src', 'pb-app-root.ts'), root)
    writeFileSync(path.join(renderer, 'src', editor), editorSource)
    return spawnSync('node', [copied], { encoding: 'utf8' })
  } finally {
    rmSync(renderer, { recursive: true, force: true })
  }
}

const nameSelector = '[data-field="name"]'
const nameField = `this.querySelector('${nameSelector}')`
const inPlaceName = ['try', 'InPlace'].join('')
const inPlaceCall = `this.#${inPlaceName}()`
const markup = '`<p></p>`'
const replaceScreen = `this.innerHTML = ${markup}`
const inPlaceRoot = `render() {\n  if (${inPlaceCall}) return\n  ${replaceScreen}\n}\n`
const recreatingRoot = `render() {\n  ${replaceScreen}\n}\n`

describe('screen state stability check', () => {
  // @verifies REQ-1139
  it('accepts a root that updates in place before replacing a screen', () => {
    const result = runCheck(inPlaceRoot)
    expect(result.status).toBe(0)
    expect(result.stderr).toBe('')
  })

  // @verifies REQ-1139
  it('accepts a root that never replaces a screen', () => {
    expect(runCheck('render() {}\n').status).toBe(0)
  })

  for (const replacement of [
    'this.innerHTML = `<div></div>`',
    'this.replaceChildren(element)',
  ]) {
    // @verifies REQ-1139
    it(`rejects a root that replaces a screen through ${replacement}`, () => {
      const result = runCheck(`render() {\n  ${replacement}\n}\n`)
      expect(result.status).toBe(1)
      expect(result.stderr).toBe(
        violations(
          'pb-app-root.ts',
          'must try an in-place screen update before it replaces a screen element',
        ),
      )
    })
  }

  // @verifies REQ-1139
  it('rejects a root whose in-place update comes after the replacement', () => {
    const result = runCheck(
      `render() {\n  ${replaceScreen}\n  ${inPlaceCall}\n}\n`,
    )
    expect(result.status).toBe(1)
  })

  // @verifies REQ-1139
  it('rejects a root that re-creates a screen on every update', () => {
    expect(runCheck(recreatingRoot).status).toBe(1)
  })

  // @verifies REQ-1139
  it('rejects an editor that reads input state back from its DOM', () => {
    const result = runCheck(inPlaceRoot, `const name = ${nameField}.value\n`)
    expect(result.status).toBe(1)
    expect(result.stderr).toBe(
      violations(editor, 'must not read input state back from its DOM'),
    )
  })

  // @verifies REQ-1139
  it('accepts an editor that focuses its input without reading it', () => {
    const result = runCheck(inPlaceRoot, `${nameField}?.focus()\n`)
    expect(result.status).toBe(0)
  })
})

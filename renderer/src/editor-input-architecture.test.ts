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

const script = path.resolve(
  __dirname,
  '../scripts/check-editor-input-architecture.mjs',
)
const editor = 'pb-configurator-fixture-editor-screen.ts'

const runCheck = (source: string) => {
  const renderer = mkdtempSync(path.join(tmpdir(), 'editor-input-'))
  try {
    mkdirSync(path.join(renderer, 'scripts'))
    mkdirSync(path.join(renderer, 'src'))
    const copied = path.join(renderer, 'scripts', path.basename(script))
    copyFileSync(script, copied)
    writeFileSync(path.join(renderer, 'src', editor), source)
    return spawnSync('node', [copied], { encoding: 'utf8' })
  } finally {
    rmSync(renderer, { recursive: true, force: true })
  }
}

describe('editor input architecture check', () => {
  for (const quote of ["'", '"']) {
    const valid = `import { TextInputBinding } from ${quote}./text-input-binding${quote}\nnew TextInputBinding()\n`

    // @verifies REQ-0965
    it(`accepts an editor with the shared binding using ${quote} quotes`, () => {
      const result = runCheck(valid)
      expect(result.status).toBe(0)
      expect(result.stderr).toBe('')
    })

    for (const listener of ['addEventListener', 'removeEventListener']) {
      // @verifies REQ-0965
      it(`rejects ${listener} for input using ${quote} quotes`, () => {
        const result = runCheck(
          `${valid}input.${listener}(${quote}input${quote}, handler)\n`,
        )
        expect(result.status).toBe(1)
        expect(result.stderr).toBe(
          `Text-input architecture violations:\n- ${editor}: must not register input listeners directly\n`,
        )
      })
    }
  }
})

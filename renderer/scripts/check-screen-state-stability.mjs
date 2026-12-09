import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptsDirectory = path.dirname(fileURLToPath(import.meta.url))
const sourceDirectory = path.resolve(scriptsDirectory, '../src')
const rootFile = 'pb-app-root.ts'
const editorPattern = /^pb-configurator-.*-editor-screen\.ts$/u
const screenReplacement = /\.innerHTML\s*=\s*`|\.replaceChildren\(/u
const inPlaceUpdateCall = /\.#\w*InPlace\w*\(/u
const inputValueRead =
  /querySelector(?:<[^>]*>)?\([^)]*data-field[^)]*\)[^;\n]*\.value\b/u
const failures = []

const rootSource = await readFile(path.join(sourceDirectory, rootFile), 'utf8')
const replacement = screenReplacement.exec(rootSource)
const inPlaceUpdate = inPlaceUpdateCall.exec(rootSource)
if (
  replacement &&
  (!inPlaceUpdate || inPlaceUpdate.index > replacement.index)
) {
  failures.push(
    `${rootFile}: must try an in-place screen update before it replaces a screen element`,
  )
}

const editorFiles = (await readdir(sourceDirectory)).filter((name) =>
  editorPattern.test(name),
)
const editorSources = await Promise.all(
  editorFiles.map(async (file) => ({
    file,
    source: await readFile(path.join(sourceDirectory, file), 'utf8'),
  })),
)

for (const { file, source } of editorSources) {
  if (inputValueRead.test(source)) {
    failures.push(`${file}: must not read input state back from its DOM`)
  }
}

if (failures.length > 0) {
  process.stderr.write(
    `Screen state violations:\n${failures.map((failure) => `- ${failure}`).join('\n')}\n`,
  )
  process.exitCode = 1
}

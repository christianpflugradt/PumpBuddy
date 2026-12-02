import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptsDirectory = path.dirname(fileURLToPath(import.meta.url))
const sourceDirectory = path.resolve(scriptsDirectory, '../src')
const editorPattern = /^pb-configurator-.*-editor-screen\.ts$/u
const bindingImport = /from\s+(?<quote>['"])\.\/text-input-binding\k<quote>/u
const directInputListener =
  /\.(?:add|remove)EventListener\(\s*(?<quote>['"])input\k<quote>/u
const editorFiles = (await readdir(sourceDirectory)).filter((file) =>
  editorPattern.test(file),
)
const editorSources = await Promise.all(
  editorFiles.map(async (file) => ({
    file,
    source: await readFile(path.join(sourceDirectory, file), 'utf8'),
  })),
)
const failures = []

for (const { file, source } of editorSources) {
  if (!bindingImport.test(source)) {
    failures.push(`${file}: must import TextInputBinding`)
  }
  if (!source.includes('new TextInputBinding(')) {
    failures.push(`${file}: must create a TextInputBinding`)
  }
  if (directInputListener.test(source)) {
    failures.push(`${file}: must not register input listeners directly`)
  }
}

if (failures.length > 0) {
  process.stderr.write(
    `Text-input architecture violations:\n${failures.map((failure) => `- ${failure}`).join('\n')}\n`,
  )
  process.exitCode = 1
}

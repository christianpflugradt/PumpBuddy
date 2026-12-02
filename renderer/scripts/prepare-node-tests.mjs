import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripTypeScriptTypes } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rendererRoot = path.resolve(__dirname, '..')

const importPattern =
  /((?:import|export)\s+(?:type\s+)?(?:[^"']*?\s+from\s+)?|import\s*\(\s*)["'](\.[^"']+)["'](\s*\)?)/gu

const toPosixPath = (value) => value.split(path.sep).join('/')

const resolveModulePath = (specifier, fromRelativePath) => {
  if (!specifier.startsWith('.')) {
    return null
  }

  if (specifier.endsWith('.ts') || specifier.endsWith('.js')) {
    return path.resolve(rendererRoot, path.dirname(fromRelativePath), specifier)
  }

  if (path.extname(specifier) === '') {
    return path.resolve(
      rendererRoot,
      path.dirname(fromRelativePath),
      `${specifier}.ts`,
    )
  }

  return null
}

const rewriteRelativeTypeScriptImports = (sourceText, fromRelativePath) =>
  sourceText.replace(importPattern, (fullMatch, prefix, specifier, suffix) => {
    const resolvedImportPath = resolveModulePath(specifier, fromRelativePath)
    if (!resolvedImportPath) {
      return fullMatch
    }

    const emittedImportPath = resolvedImportPath.replace(/\.ts$/u, '.js')
    const relativeImportPath = path.relative(
      path.resolve(rendererRoot, path.dirname(fromRelativePath)),
      emittedImportPath,
    )
    const normalizedImportPath = toPosixPath(
      relativeImportPath.startsWith('.')
        ? relativeImportPath
        : `./${relativeImportPath}`,
    )

    return `${prefix}"${normalizedImportPath}"${suffix}`
  })

const collectRelativeTypeScriptImports = (sourceText) =>
  Array.from(sourceText.matchAll(importPattern), (match) => match[2]).filter(
    (specifier) => {
      if (!specifier.startsWith('.')) {
        return false
      }

      if (specifier.endsWith('.ts') || specifier.endsWith('.js')) {
        return true
      }

      return path.extname(specifier) === ''
    },
  )

const transpileFile = async (relativePath, outputRoot, seen) => {
  if (seen.has(relativePath)) {
    return
  }

  seen.add(relativePath)

  const sourcePath = path.join(rendererRoot, relativePath)
  const sourceText = await fs.readFile(sourcePath, 'utf8')
  const rewrittenSource = rewriteRelativeTypeScriptImports(
    sourceText,
    relativePath,
  )

  for (const specifier of collectRelativeTypeScriptImports(sourceText)) {
    const resolvedImportPath = resolveModulePath(specifier, relativePath)
    if (!resolvedImportPath) {
      continue
    }
    const importedPath = path.relative(rendererRoot, resolvedImportPath)
    await transpileFile(importedPath, outputRoot, seen)
  }

  const transpiled = sourcePath.endsWith('.ts')
    ? stripTypeScriptTypes(rewrittenSource, {
        sourceUrl: sourcePath,
      })
    : rewrittenSource

  const outputPath = path.join(
    outputRoot,
    relativePath.replace(/\.ts$/u, '.js'),
  )
  await fs.mkdir(path.dirname(outputPath), { recursive: true })
  await fs.writeFile(outputPath, transpiled, 'utf8')
}

export const prepareNodeTestEntry = async (entryPoint) => {
  const relativeEntryPoint = path.relative(
    rendererRoot,
    path.resolve(rendererRoot, entryPoint),
  )
  const outputRoot = await fs.mkdtemp(
    path.join(os.tmpdir(), 'pumpbuddy-renderer-tests-'),
  )
  await transpileFile(relativeEntryPoint, outputRoot, new Set())
  return path.join(outputRoot, relativeEntryPoint.replace(/\.ts$/u, '.js'))
}

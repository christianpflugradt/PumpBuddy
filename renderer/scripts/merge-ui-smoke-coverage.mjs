import fs from 'node:fs/promises'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const cwd = process.cwd()
const repoRoot = path.resolve(cwd, '..')
const coverageDir = path.join(cwd, 'coverage')
const baseCoveragePath = path.join(coverageDir, 'coverage-final.json')
const uiSmokeCoverageDir = path.join(coverageDir, 'ui-smoke')
const uiSmokeMergedPath = path.join(coverageDir, 'coverage-ui-smoke.json')
const mergedPath = path.join(coverageDir, 'coverage-merged.json')
const metricOutputDir =
  process.env.COVERAGE_METRIC_OUTPUT_DIR ??
  path.join(repoRoot, 'build', 'statistics')
const metricJsonPath = path.join(metricOutputDir, 'renderer-coverage.json')
const metricScriptPath = path.join(
  repoRoot,
  'tools',
  'write-coverage-metric.py',
)

const pathExists = async (targetPath) => {
  try {
    await fs.access(targetPath)
    return true
  } catch {
    return false
  }
}

const readJson = async (filePath) =>
  JSON.parse(await fs.readFile(filePath, 'utf8'))

const addHits = (prior, value) => (Number(prior) || 0) + (Number(value) || 0)

const mergeHitArrays = (prior, value) => {
  const priorHits = Array.isArray(prior) ? prior : []
  const nextLength = Math.max(priorHits.length, value.length)
  return Array.from({ length: nextLength }, (_, idx) =>
    addHits(priorHits[idx], value[idx]),
  )
}

const mergeMetric = (targetMetric, sourceMetric) => {
  for (const [key, value] of Object.entries(sourceMetric)) {
    targetMetric[key] = Array.isArray(value)
      ? mergeHitArrays(targetMetric[key], value)
      : addHits(targetMetric[key], value)
  }
  return targetMetric
}

const mergeIstanbulMaps = (target, source) => {
  for (const [filePath, sourceFileCoverage] of Object.entries(source)) {
    if (!target[filePath]) {
      target[filePath] = sourceFileCoverage
      continue
    }

    const targetFileCoverage = target[filePath]
    for (const metric of ['s', 'f', 'b']) {
      targetFileCoverage[metric] = mergeMetric(
        targetFileCoverage[metric] ?? {},
        sourceFileCoverage[metric] ?? {},
      )
    }
  }
}

const lineCoverageFromLineHits = (lineHits) =>
  Object.values(lineHits).map((hits) => Number(hits) > 0)

const lineCoverageFromStatements = (fileCoverage) => {
  const statementLineHits = new Map()
  for (const [key, rawHits] of Object.entries(fileCoverage.s)) {
    const line = fileCoverage.statementMap[key]?.start?.line
    if (typeof line !== 'number') {
      continue
    }
    const isCovered = Number(rawHits) > 0
    statementLineHits.set(
      line,
      (statementLineHits.get(line) ?? false) || isCovered,
    )
  }
  return [...statementLineHits.values()]
}

const lineCoverage = (fileCoverage) => {
  if (!fileCoverage || typeof fileCoverage !== 'object') {
    return []
  }
  const lineHits = fileCoverage.l
  if (lineHits && typeof lineHits === 'object') {
    return lineCoverageFromLineHits(lineHits)
  }
  if (!fileCoverage.s || !fileCoverage.statementMap) {
    return []
  }
  return lineCoverageFromStatements(fileCoverage)
}

const buildSummary = (coverageMap) => {
  const lines = Object.values(coverageMap).flatMap(lineCoverage)
  const linesTotal = lines.length
  const linesCovered = lines.filter(Boolean).length

  return {
    total: {
      lines: {
        total: linesTotal,
        covered: linesCovered,
        skipped: 0,
        pct: linesTotal > 0 ? (linesCovered / linesTotal) * 100 : 0,
      },
    },
  }
}

if (!(await pathExists(baseCoveragePath))) {
  console.error('Expected base coverage file missing:', baseCoveragePath)
  process.exit(1)
}

const writeMetric = (linePercent) => {
  const metricResult = spawnSync(
    'python3',
    [
      metricScriptPath,
      metricJsonPath,
      'renderer coverage',
      linePercent.toFixed(2),
      'line',
      'all files',
    ],
    { cwd: repoRoot, encoding: 'utf8' },
  )

  if (metricResult.stdout) {
    process.stdout.write(metricResult.stdout)
  }
  if (metricResult.stderr) {
    process.stderr.write(metricResult.stderr)
  }
  if (metricResult.status !== 0) {
    process.exit(metricResult.status ?? 1)
  }
}

if (!(await pathExists(uiSmokeCoverageDir))) {
  console.log(
    'No UI smoke coverage directory found, leaving Vitest coverage unchanged.',
  )
  const baseCoverageMap = await readJson(baseCoveragePath)
  const baseSummary = buildSummary(baseCoverageMap)
  writeMetric(baseSummary.total.lines.pct)
  process.exit(0)
}

const coverageFiles = (await fs.readdir(uiSmokeCoverageDir))
  .filter((entry) => entry.endsWith('.json'))
  .map((entry) => path.join(uiSmokeCoverageDir, entry))

if (coverageFiles.length === 0) {
  console.log(
    'No UI smoke coverage files found, leaving Vitest coverage unchanged.',
  )
  const baseCoverageMap = await readJson(baseCoveragePath)
  const baseSummary = buildSummary(baseCoverageMap)
  writeMetric(baseSummary.total.lines.pct)
  process.exit(0)
}

const combinedUiSmokeMap = {}
for (const filePath of coverageFiles) {
  const coverageMap = await readJson(filePath)
  mergeIstanbulMaps(combinedUiSmokeMap, coverageMap)
}

await fs.writeFile(
  uiSmokeMergedPath,
  JSON.stringify(combinedUiSmokeMap),
  'utf8',
)

const baseCoverageMap = await readJson(baseCoveragePath)
mergeIstanbulMaps(baseCoverageMap, combinedUiSmokeMap)
await fs.writeFile(mergedPath, JSON.stringify(baseCoverageMap), 'utf8')
await fs.writeFile(baseCoveragePath, JSON.stringify(baseCoverageMap), 'utf8')

const summary = buildSummary(baseCoverageMap)
await fs.writeFile(
  path.join(coverageDir, 'coverage-summary.json'),
  JSON.stringify(summary, null, 2),
  'utf8',
)
await fs.writeFile(
  path.join(coverageDir, 'ui-smoke-summary.json'),
  JSON.stringify(summary, null, 2),
  'utf8',
)

if (process.env.WRITE_COVERAGE_METRICS === '1') {
  writeMetric(summary.total.lines.pct)
}

console.log(`Merged UI smoke coverage from ${coverageFiles.length} file(s).`)

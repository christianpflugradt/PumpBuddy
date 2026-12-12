import { fork, spawn } from 'node:child_process'
import { once } from 'node:events'

const childOptions = { detached: true, stdio: 'inherit' }
const timeoutMs = 15 * 60 * 1000
const preview = fork(new URL('./serve-ui-smoke.mjs', import.meta.url), {
  ...childOptions,
  stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
})
let playwright
let stopping = false

function signalGroup(child, signal) {
  if (!child?.pid) {
    return
  }
  try {
    process.kill(-child.pid, signal)
  } catch (error) {
    if (error.code !== 'ESRCH') {
      throw error
    }
  }
}

function stop(status) {
  if (stopping) {
    return
  }
  stopping = true
  process.exitCode = status
  signalGroup(preview, 'SIGKILL')
  if (!playwright) {
    return
  }

  signalGroup(playwright, 'SIGINT')
  const cleanupDeadline = setTimeout(
    () => signalGroup(playwright, 'SIGKILL'),
    5000,
  ).unref()
  playwright.once('close', () => clearTimeout(cleanupDeadline))
}

process.on('exit', () => {
  signalGroup(preview, 'SIGKILL')
  signalGroup(playwright, 'SIGKILL')
})
process.on('SIGINT', () => stop(130))
process.on('SIGTERM', () => stop(143))
const deadline = setTimeout(() => {
  process.stderr.write('UI smoke tests exceeded the 15-minute time limit.\n')
  stop(1)
}, timeoutMs)

const previewStopped = once(preview, 'exit').then(([status, signal]) => {
  throw new Error(`UI smoke preview exited (${signal ?? status}).`)
})

try {
  const [port] = await Promise.race([once(preview, 'message'), previewStopped])
  process.stdout.write(
    `UI smoke preview listening on http://localhost:${port}\n`,
  )
  process.env.PLAYWRIGHT_PORT = String(port)
  process.env.PLAYWRIGHT_PREVIEW_STARTED = '1'
  playwright = spawn(
    'node_modules/.bin/playwright',
    ['test', ...process.argv.slice(2)],
    childOptions,
  )
  const [status] = await Promise.race([
    once(playwright, 'exit'),
    previewStopped,
  ])
  if (!stopping) {
    process.exitCode = status ?? 1
  }
} catch (error) {
  if (!stopping) {
    process.stderr.write(`${error.message}\n`)
    stop(1)
  }
} finally {
  clearTimeout(deadline)
  if (!stopping) {
    signalGroup(preview, 'SIGKILL')
  }
}

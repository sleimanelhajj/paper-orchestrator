import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import { afterAll } from 'vitest'

// Remove every fake CLI folder when the test file that created them finishes.
const created: string[] = []
afterAll(async () => {
  await Promise.all(created.splice(0).map((d) => fs.rm(d, { recursive: true, force: true }).catch(() => undefined)))
})

/**
 * Creates fake claude/codex executables (node script + .cmd shim on Windows).
 * Behaviour is controlled by <dir>/mode.json: { mode, answer }. Calls are logged to <dir>/calls.jsonl.
 */
export async function makeFakeCli(kind: 'claude' | 'codex'): Promise<{ dir: string; cli: string; setMode: (m: object) => Promise<void>; calls: () => Promise<any[]> }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), `fake-${kind}-`))
  created.push(dir)
  const script = path.join(dir, 'fake.js')
  await fs.writeFile(
    script,
    `
const fs = require('fs'), path = require('path')
const dir = ${JSON.stringify(dir)}
let input = ''
process.stdin.on('data', d => input += d)
process.stdin.on('end', () => {
  const args = process.argv.slice(2)
  const mode = JSON.parse(fs.readFileSync(path.join(dir, 'mode.json'), 'utf8'))
  const callsFile = path.join(dir, 'calls.jsonl')
  const n = fs.existsSync(callsFile) ? fs.readFileSync(callsFile, 'utf8').split('\\n').filter(Boolean).length : 0
  const sysIdx = args.indexOf('--system-prompt-file')
  fs.appendFileSync(callsFile, JSON.stringify({ args, input, cwd: process.cwd(), env: { a: process.env.ANTHROPIC_API_KEY || null, o: process.env.OPENAI_API_KEY || null }, system: sysIdx >= 0 ? fs.readFileSync(args[sysIdx+1], 'utf8') : null, t: Date.now() }) + '\\n')
  const answers = mode.answers || [mode.answer || 'hello']
  const answer = answers[Math.min(n, answers.length - 1)]
  const failFirst = mode.failFirst || 0
  if (mode.sleepMs) { setTimeout(go, mode.sleepMs) } else go()
  function go() {
  if (mode.mode === 'transient' && n < failFirst) { ${kind === 'claude' ? `console.log(JSON.stringify({type:'result',is_error:true,result:'API Error: 529 overloaded_error'}))` : `console.error('stream error: 503 Service Unavailable')`}; process.exit(${kind === 'claude' ? 0 : 1}) }
  if (mode.mode === 'limit') { ${kind === 'claude' ? `console.log(JSON.stringify({type:'result',is_error:true,result:'Claude AI usage limit reached|1700000000'}))` : `console.error('Error: usage limit reached, try again later')`}; process.exit(${kind === 'claude' ? 0 : 1}) }
  if (mode.mode === 'auth') { ${kind === 'claude' ? `console.log(JSON.stringify({type:'result',is_error:true,result:'Invalid API key - Please run /login'}))` : `console.error('Not logged in. Run codex login')`}; process.exit(${kind === 'claude' ? 0 : 1}) }
  if (mode.mode === 'other') { console.error('kaboom'); process.exit(2) }
  ${
    kind === 'claude'
      ? `console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,result:answer}))`
      : `const oi = args.indexOf('-o'); fs.writeFileSync(args[oi+1], answer)`
  }
  process.exit(0)
  }
})
`
  )
  const cli = path.join(dir, process.platform === 'win32' ? `${kind}.cmd` : kind)
  if (process.platform === 'win32') {
    await fs.writeFile(cli, `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`)
  } else {
    await fs.writeFile(cli, `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`, { mode: 0o755 })
  }
  const setMode = (m: object): Promise<void> => fs.writeFile(path.join(dir, 'mode.json'), JSON.stringify(m))
  await setMode({ mode: 'ok', answer: 'hello' })
  const calls = async (): Promise<any[]> => {
    try {
      return (await fs.readFile(path.join(dir, 'calls.jsonl'), 'utf8')).split('\n').filter(Boolean).map((l) => JSON.parse(l))
    } catch {
      return []
    }
  }
  return { dir, cli, setMode, calls }
}

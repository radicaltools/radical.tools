// The live Forge tests' harness (forge-live/run.ts, `npm run forge:live`),
// run whole with stand-ins for what costs money: Studio's Playwright run
// (npx), Claude Code (claude) and the API (a local server). The harness
// itself is the real one, copied beside the stand-ins so that the
// repository it works in is theirs. What it starts, with which model and
// key, and what it reports is what is checked; that Forge does well with a
// real model is what the live run is for.
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import { serializeToMdFolder } from '@radical/common/formats/mdFolder'
import type { C4Node, C4Relation, DiagramData } from '@radical/common/c4'

const BENCH = fileURLToPath(new URL('..', import.meta.url))
const ROOT = join(BENCH, '../..')
const require = createRequire(import.meta.url)
const TSX = join(dirname(require.resolve('tsx/package.json')), 'dist/cli.mjs')

const node = (id: string, type: string, label: string, extra: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label, x: 0, y: 0, width: 200, height: 80, collapsed: false, ...extra }) as unknown as C4Node
/** What a run leaves: all the brief expects but the requirement of the three days. */
const forged: DiagramData = {
  nodes: [
    node('n', 'need', 'Click & collect', { description: 'Readers get an e-mail when the book is ready.' }),
    node('r1', 'requirement', 'Send the e-mail', { ears_type: 'event-driven', trigger: 'a book is ready', action: 'send the reader an e-mail' }),
    node('sm', 'state-machine', 'Reservation lifecycle', { subject: 'Reservation' }),
    node('e', 'entity', 'Reservation'),
    node('s1', 'scenario', 'Ready e-mail'), node('s2', 'scenario', 'Collected'), node('s3', 'scenario', 'Cancelled'),
    node('m', 'mockup', "Today's reservations", { description: 'For the staff at the counter' }),
    node('f', 'fitness-fn', 'Reservations load fast'),
  ],
  relations: [{ id: 'd1', sourceId: 'r1', targetId: 'n', relationType: 'derives', quote: 'Readers get an e-mail when the book is ready' } as unknown as C4Relation],
  metamodel: builtInGovernanceMetamodel(),
}

/** What every stand-in does first: a line of what it was started with. */
const LOG = `const fs = require('node:fs'), path = require('node:path')
const log = (who, more) => fs.appendFileSync(process.env.FORGE_LIVE_TEST_LOG, JSON.stringify({ who, args: process.argv.slice(2), cwd: process.cwd(), apiKey: process.env.ANTHROPIC_API_KEY ?? null, ...more }) + '\\n')
const folder = (from) => { for (const [file, text] of Object.entries(JSON.parse(fs.readFileSync(from, 'utf8')))) { const to = path.join('.radical/model', file); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text) } }
`
/** `radical setup` in the agent's working folder: an empty model. */
const RADICAL = `${LOG}log('radical')
folder(process.env.FORGE_LIVE_TEST_EMPTY)
`
/** Claude Code headless: leaves the model in the folder, says how it signed in and what it cost. */
const CLAUDE = `#!/usr/bin/env node
${LOG}log('claude')
folder(process.env.FORGE_LIVE_TEST_FORGED)
console.log(JSON.stringify({ type: 'system', subtype: 'init', apiKeySource: 'none' }))
console.log(JSON.stringify({ type: 'result', total_cost_usd: 0.37, num_turns: 12 }))
`
/** Studio's run (npx playwright test -c playwright.live.config.ts): the model and what the run took. */
const NPX = `#!/usr/bin/env node
${LOG}log('npx', { model: process.env.FORGE_LIVE_MODEL, brief: path.basename(process.env.FORGE_LIVE_BRIEF) })
fs.mkdirSync(process.env.FORGE_LIVE_OUT, { recursive: true })
fs.copyFileSync(process.env.FORGE_LIVE_TEST_STUDIO, path.join(process.env.FORGE_LIVE_OUT, 'model.json'))
fs.writeFileSync(path.join(process.env.FORGE_LIVE_OUT, 'run.json'), JSON.stringify({ stopped: [], errors: [], tokens: '1.2M', minutes: 3 }))
`

interface Started { who: string; args: string[]; cwd: string; apiKey: string | null; model?: string; brief?: string }
interface Judged { model: string; key: string | undefined }

let sandbox = ''
let api: Server
const judged: Judged[] = []

beforeAll(async () => {
  sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'forge-live-harness-')))
  const at = (...parts: string[]): string => join(sandbox, ...parts)
  // The harness as it is, in a repository of stand-ins.
  mkdirSync(at('apps/bench/harness'), { recursive: true })
  cpSync(join(BENCH, 'forge-live'), at('apps/bench/forge-live'), { recursive: true })
  cpSync(join(BENCH, 'harness/po.mjs'), at('apps/bench/harness/po.mjs'))
  cpSync(join(BENCH, 'package.json'), at('apps/bench/package.json'))
  symlinkSync(join(ROOT, 'node_modules'), at('node_modules'), 'dir')
  mkdirSync(at('apps/e2e'), { recursive: true })
  mkdirSync(at('apps/cli/dist'), { recursive: true })
  writeFileSync(at('apps/cli/dist/index.js'), RADICAL)
  mkdirSync(at('bin'))
  for (const [name, script] of [['claude', CLAUDE], ['npx', NPX]] as const) {
    writeFileSync(at('bin', name), script)
    chmodSync(at('bin', name), 0o755)
  }
  writeFileSync(at('empty.json'), JSON.stringify(serializeToMdFolder({ nodes: [], relations: [], metamodel: builtInGovernanceMetamodel() }, 'Forge live')))
  writeFileSync(at('forged.json'), JSON.stringify(serializeToMdFolder(forged, 'Forge live')))
  writeFileSync(at('studio.json'), JSON.stringify({ nodes: forged.nodes, relations: forged.relations }))
  // The API the judging model is asked on.
  api = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      const asked = JSON.parse(body) as { model: string }
      // The key, in whichever header the SDK sends it.
      const key = (req.headers['x-api-key'] as string | undefined) ?? req.headers.authorization?.replace(/^Bearer /, '')
      judged.push({ model: asked.model, key })
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({
        id: 'msg_test', type: 'message', role: 'assistant', model: asked.model, stop_reason: 'end_turn', stop_sequence: null,
        content: [{ type: 'text', text: '{"score": 8, "reasons": "Covers the brief."}' }], usage: { input_tokens: 1, output_tokens: 1 },
      }))
    })
  })
  await new Promise<void>((done) => api.listen(0, '127.0.0.1', done))
})

afterAll(async () => {
  await new Promise((done) => api.close(done))
  rmSync(sandbox, { recursive: true, force: true })
})

/** One start of the harness: what it started, what it printed and wrote. */
async function forgeLive(args: string[], key: string | null = 'key-of-the-run'): Promise<{ status: number | null; started: Started[]; report: string; stderr: string }> {
  const log = join(sandbox, 'started.jsonl')
  writeFileSync(log, '')
  judged.length = 0
  rmSync(join(sandbox, 'apps/bench/runs'), { recursive: true, force: true })
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${join(sandbox, 'bin')}:${process.env.PATH}`,
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${(api.address() as { port: number }).port}`,
    FORGE_LIVE_TEST_LOG: log,
    FORGE_LIVE_TEST_EMPTY: join(sandbox, 'empty.json'),
    FORGE_LIVE_TEST_FORGED: join(sandbox, 'forged.json'),
    FORGE_LIVE_TEST_STUDIO: join(sandbox, 'studio.json'),
  }
  delete env.FORGE_LIVE_MODEL
  delete env.ANTHROPIC_AUTH_TOKEN
  if (key) env.ANTHROPIC_API_KEY = key
  else delete env.ANTHROPIC_API_KEY
  const child = spawn(process.execPath, [TSX, 'forge-live/run.ts', ...args], { cwd: join(sandbox, 'apps/bench'), env, stdio: ['ignore', 'ignore', 'pipe'] })
  let stderr = ''
  child.stderr.on('data', (chunk) => (stderr += chunk))
  const status = await new Promise<number | null>((done) => child.on('close', done))
  const started = readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as Started)
  let report = ''
  try {
    const runs = join(sandbox, 'apps/bench/runs/forge-live')
    report = readFileSync(join(runs, readdirSync(runs)[0], 'report.md'), 'utf8')
  } catch { /* no run, no report */ }
  return { status, started, report, stderr }
}

const after = (args: string[], flag: string): string => args[args.indexOf(flag) + 1]

describe('the live Forge tests, started with npm run forge:live', () => {
  it('is the script forge:live of apps/bench, which the Forge live workflow runs', () => {
    expect((JSON.parse(readFileSync(join(BENCH, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts['forge:live']).toBe('tsx forge-live/run.ts')
    expect(readFileSync(join(ROOT, '.github/workflows/forge-live.yml'), 'utf8')).toMatch(/^\s+npm run forge:live -w @radical\/bench -- "\$@"$/m)
  })

  it('runs Forge on the brief in Studio with the API key and through Claude Code without it, on claude-haiku-4-5, and reports each run', async () => {
    const run = await forgeLive([])
    const [studio, setup, claude] = ['npx', 'radical', 'claude'].map((who) => run.started.filter((s) => s.who === who))

    // Studio: the live Playwright run of the e2e suite, on the API with the key, as Studio's users are.
    expect(studio).toHaveLength(1)
    expect(studio[0].args).toEqual(['playwright', 'test', '-c', 'playwright.live.config.ts'])
    expect(studio[0].cwd).toBe(join(sandbox, 'apps/e2e'))
    expect(studio[0]).toMatchObject({ apiKey: 'key-of-the-run', model: 'claude-haiku-4-5', brief: 'click-and-collect.json' })

    // The agent: Claude Code headless in a folder radical setup prepared, over the MCP server and a product owner.
    expect(setup).toHaveLength(1)
    expect(setup[0].args.slice(0, 4)).toEqual(['setup', '--yes', '--client', 'claude-code'])
    expect(claude).toHaveLength(1)
    expect(claude[0].cwd).toBe(setup[0].cwd)
    expect(claude[0].args[0]).toBe('-p')
    expect(claude[0].args[1]).toContain('Run Radical Forge on the description below')
    expect(claude[0].args[1]).toContain('Readers reserve a book online')
    expect(claude[0].args[1]).toContain('ask the product owner with ask_product_owner')
    expect(after(claude[0].args, '--model')).toBe('claude-haiku-4-5')
    const servers = (JSON.parse(after(claude[0].args, '--mcp-config')) as { mcpServers: Record<string, { type: string; url?: string; command?: string; args?: string[] }> }).mcpServers
    expect(servers['radical-architecture']).toEqual({ type: 'stdio', command: 'node', args: [join(sandbox, 'apps/mcp/dist/index.js'), '--folder', '.radical/model'] })
    expect(servers['product-owner']).toMatchObject({ type: 'http', url: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/) })
    // On its own login: the key is kept from it.
    expect(claude[0].apiKey).toBeNull()

    // Each run judged by the same model, on the API with the key.
    expect(judged).toEqual([{ model: 'claude-haiku-4-5', key: 'key-of-the-run' }, { model: 'claude-haiku-4-5', key: 'key-of-the-run' }])

    // The report: the model, each run's counts and check, what it took, how the agent signed in, what the checks found.
    const lines = run.report.split('\n')
    expect(lines[0]).toBe('# Live Forge tests — claude-haiku-4-5')
    expect(run.report).toMatch(/^## Click & collect for a bookshop \(click-and-collect\): FAILS on \d+$/m)
    expect(lines).toContain('| requirement | 1 | 1 |')
    expect(lines).toContain('| scenario | 3 | 3 |')
    expect(run.report).toMatch(/^\| check \| (passes|fails \(\d+\)) \| (passes|fails \(\d+\)) \|$/m)
    expect(lines).toContain('| judged: the brief | 8/10 | 8/10 |')
    expect(lines).toContain('| usage | API: {"minutes":3,"tokens":1200000} | Claude Code login: {"estimatedCostUsd":0.37,"turns":12,"poQuestions":0} |')
    expect(lines).toContain('- **expectation** (studio): missing a requirement quoting the three days (0 of the 1 requirement it needs)')
    expect(lines).toContain('- **expectation** (agent): missing a requirement quoting the three days (0 of the 1 requirement it needs)')
    // A brief that fails fails the run.
    expect(run.status).toBe(1)
  }, 120_000)

  it('runs with another model when one is chosen, and one side alone when asked', async () => {
    const run = await forgeLive(['--model', 'sonnet', '--only', 'agent'])
    expect(run.started.filter((s) => s.who === 'npx')).toEqual([])
    const claude = run.started.find((s) => s.who === 'claude')!
    expect(after(claude.args, '--model')).toBe('claude-sonnet-5-5')
    expect(judged).toEqual([{ model: 'claude-sonnet-5-5', key: 'key-of-the-run' }])
    expect(run.report.split('\n')[0]).toBe('# Live Forge tests — claude-sonnet-5-5')
  }, 120_000)

  it('starts nothing without the API key', async () => {
    const run = await forgeLive([], null)
    expect(run.status).toBe(2)
    expect(run.stderr).toContain('ANTHROPIC_API_KEY is not set')
    expect(run.started).toEqual([])
    expect(run.report).toBe('')
  }, 120_000)
})

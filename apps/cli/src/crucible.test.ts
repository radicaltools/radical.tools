import { afterEach, describe, expect, it } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeFinding } from '@radical/crucible/findings'
import { main } from './cli'
import { exampleFuzzFile, exampleSpec } from './crucible'

const dirs: string[] = []
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true })
})

async function run(cwd: string, ...args: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = ''
  let err = ''
  const code = await main(['crucible', ...args], { cwd, out: (t) => { out += `${t}\n` }, err: (t) => { err += `${t}\n` } })
  return { code, out, err }
}

async function repository(files: Record<string, string> = {}): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), 'radical-crucible-'))
  dirs.push(cwd)
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd })
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(cwd, path)), { recursive: true })
    await writeFile(join(cwd, path), text)
  }
  return cwd
}

const snapshot = (cwd: string, paths: string[]) => paths.map((p) => (existsSync(join(cwd, p)) ? readFileSync(join(cwd, p), 'utf8') : null))

describe('radical crucible init', () => {
  it('writes the settings, a fuzz file and the rounds folder in .gitignore, and run again keeps each', async () => {
    const cwd = await repository({ 'package.json': JSON.stringify({ name: 'shop', devDependencies: { vitest: '^3.2.0' } }), '.gitignore': 'node_modules/' })
    const first = await run(cwd, 'init')
    expect(first.code).toBe(0)
    expect(first.out).toContain('Wrote  .radical/crucible/crucible.json')
    expect(first.out).toContain('Wrote  .radical/crucible/suites/counter.json')
    expect(first.out).toContain('Wrote  tests/example.fuzz.test.mjs')
    expect(JSON.parse(readFileSync(join(cwd, '.radical/crucible/suites/counter.json'), 'utf8'))).toMatchObject({
      suite: 'counter', implementation: 'tests/example.fuzz.test.mjs',
      worlds: [{ name: 'empty', seed: 1, runs: 100, length: 20 }], actions: [{ name: 'add', weight: 3 }, { name: 'reset', weight: 1 }], rules: [{ name: 'withinLimit' }],
    })
    expect(readFileSync(join(cwd, 'tests/example.fuzz.test.mjs'), 'utf8')).toContain("import spec from '../.radical/crucible/suites/counter.json'")
    expect(first.out).toContain('Wrote  .gitignore (.radical/crucible/rounds/)')
    expect(first.out).toContain('npm install --save-dev @radicaltools/crucible @radicaltools/cli')
    expect(JSON.parse(readFileSync(join(cwd, '.radical/crucible/crucible.json'), 'utf8'))).toEqual({
      findings: '.radical/crucible/findings', fuzz: [{ file: 'tests/example.fuzz.test.mjs', cwd: '.' }],
    })
    expect(readFileSync(join(cwd, '.gitignore'), 'utf8')).toBe('node_modules/\n.radical/crucible/rounds/\n')

    const paths = ['.radical/crucible/crucible.json', '.radical/crucible/suites/counter.json', 'tests/example.fuzz.test.mjs', '.gitignore']
    const before = snapshot(cwd, paths)
    const second = await run(cwd, 'init')
    expect(second.code).toBe(0)
    expect(second.out).toContain('Kept   .radical/crucible/crucible.json (it exists)')
    expect(second.out).toContain('Kept   .radical/crucible/suites/counter.json (it exists)')
    expect(second.out).toContain('Kept   tests/example.fuzz.test.mjs (it exists)')
    expect(second.out).toContain('Kept   .gitignore (it ignores .radical/crucible/rounds/)')
    expect(snapshot(cwd, paths)).toEqual(before)
  })

  it('writes a TypeScript fuzz file where the repository has a tsconfig.json, or the file it is given', async () => {
    const cwd = await repository({ 'tsconfig.json': '{}' })
    expect((await run(cwd, 'init')).out).toContain('Wrote  tests/example.fuzz.test.ts')
    const other = await repository()
    await run(other, 'init', '--file', 'spec/cart.fuzz.test.mjs')
    expect(existsSync(join(other, 'spec/cart.fuzz.test.mjs'))).toBe(true)
    expect(JSON.parse(readFileSync(join(other, '.radical/crucible/crucible.json'), 'utf8')).fuzz).toEqual([{ file: 'spec/cart.fuzz.test.mjs', cwd: '.' }])
  })

  it('writes a spec and a fuzz file that implements it, whose world and rule pass, in JavaScript and in TypeScript', async () => {
    // Inside this workspace, so that the engine resolves: the published
    // package's names point at its sources here.
    const here = dirname(fileURLToPath(import.meta.url))
    const folder = await mkdtemp(join(here, '..', '.crucible-example-'))
    dirs.push(folder)
    await mkdir(join(folder, 'suites'), { recursive: true })
    for (const [file, typescript] of [['a.fuzz.test.mjs', false], ['b.fuzz.test.ts', true]] as const) {
      await writeFile(join(folder, 'suites', `${file}.json`), JSON.stringify(exampleSpec(file)))
      const text = exampleFuzzFile(file, typescript, `suites/${file}.json`)
        .replace("from '@radicaltools/crucible/vitest'", "from '@radical/crucible/vitest'")
        .replace("from '@radicaltools/crucible'", "from '@radical/crucible'")
      await writeFile(join(folder, file), text)
    }
    const vitest = resolve(here, '../../../node_modules/vitest/vitest.mjs')
    const r = spawnSync(process.execPath, [vitest, 'run', '--root', folder, '--reporter=json'], { cwd: folder, encoding: 'utf8' })
    const report = JSON.parse(r.stdout.slice(r.stdout.indexOf('{')))
    const cases = report.testResults.flatMap((f: { assertionResults: { title: string; status: string }[] }) => f.assertionResults.map((t) => `${t.title}: ${t.status}`))
    expect(cases.sort()).toEqual([
      'in world empty: passed', 'in world empty: passed',
      'in world empty: withinLimit holds: passed', 'in world empty: withinLimit holds: passed',
      'the implementation follows the spec: passed', 'the implementation follows the spec: passed',
    ])
  })
})

describe('radical crucible init --explore', () => {
  const vite = {
    'package.json': JSON.stringify({ name: 'shop', scripts: { build: 'vite build', test: 'vitest' }, devDependencies: { vite: '^6.0.0', vitest: '^3.2.0', '@playwright/test': '^1.50.0' } }),
    'package-lock.json': '{}',
    'vite.config.ts': "export default { build: { outDir: './web-dist' } }",
    'playwright.config.ts': "export default { testDir: './e2e', webServer: { command: 'npm run preview', port: 4173 } }",
    'README.md': '# Shop',
    '.radical/model/radical.md': '# model',
  }

  it('finds how to build, serve and harden from the repository\'s files, and run again keeps them', async () => {
    const cwd = await repository(vite)
    const first = await run(cwd, 'init', '--explore')
    expect(first.code).toBe(0)
    const settings = JSON.parse(readFileSync(join(cwd, '.radical/crucible/crucible.json'), 'utf8'))
    expect(settings.fuzz).toEqual([{ file: 'tests/example.fuzz.test.mjs', cwd: '.' }])
    expect(settings.explore).toEqual({
      rounds: '.radical/crucible/rounds', brief: 'README.md', known: [], model: '.radical/model',
      build: [['npm', 'run', 'build']], copy: { app: 'web-dist' },
      serve: [{ cwd: '.', command: ['npx', 'vite', 'preview', '--port', '{port}', '--strictPort', '--outDir', '{build}/app'] }],
      ports: 4500,
      rules: ['Do not change the repository: write scripts, screenshots and notes only in your run\'s folder.', 'Do not edit .radical/model: copy it into your run\'s folder first.'],
    })
    expect(settings.runners).toEqual([{
      files: 'e2e/', cwd: '.', command: ['npx', 'playwright', 'test', '{file}', '-g', '{name}', '--reporter', 'line'], build: [['npm', 'run', 'build']],
      repeat: ['npx', 'playwright', 'test', '{file}', '-g', '{name}', '--repeat-each', '{runs}', '--workers', '{runs}', '--reporter', 'line'],
    }])
    expect(first.out).toContain('  serve: vite preview of a copy of web-dist (outDir of vite.config.ts)')
    expect(first.out).toContain('  runner: Playwright for e2e/ (testDir of playwright.config.ts)')
    expect(first.out).not.toContain('Not found')

    const before = snapshot(cwd, ['.radical/crucible/crucible.json'])
    const second = await run(cwd, 'init', '--explore')
    expect(second.out).toContain('Kept   .radical/crucible/crucible.json (it has explore settings)')
    expect(snapshot(cwd, ['.radical/crucible/crucible.json'])).toEqual(before)
  })

  it('adds explore settings to settings that have none, keeping their keys, and says what it could not find', async () => {
    const cwd = await repository({
      'package.json': JSON.stringify({ name: 'lib', devDependencies: { vitest: '^3.2.0' } }),
      '.radical/crucible/crucible.json': JSON.stringify({ findings: '.radical/crucible/findings', fuzz: [{ file: 'tests/a.fuzz.test.mjs', cwd: '.' }] }),
    })
    const { code, out } = await run(cwd, 'init', '--explore')
    expect(code).toBe(0)
    expect(out).toContain('Added  explore settings to .radical/crucible/crucible.json')
    const settings = JSON.parse(readFileSync(join(cwd, '.radical/crucible/crucible.json'), 'utf8'))
    expect(settings.fuzz).toEqual([{ file: 'tests/a.fuzz.test.mjs', cwd: '.' }])
    expect(settings.runners).toBeUndefined()
    expect(settings.explore).toMatchObject({ build: [], copy: {}, serve: [], known: [] })
    expect(out).toContain('Not found: fill in by hand in .radical/crucible/crucible.json:')
    expect(out).toContain('To check:\n  build: no build script, so a round builds nothing')
    expect(out.slice(out.indexOf('Not found'), out.indexOf('To check:'))).not.toContain('build:')
    expect(out).toContain('  serve: no Vite, Next or start script')
    expect(out).toContain('  brief: no ')
  })

  it('serves with the start script on PORT through the lockfile\'s package manager', async () => {
    const cwd = await repository({ 'package.json': JSON.stringify({ scripts: { start: 'node server.js' } }), 'pnpm-lock.yaml': '' })
    const { out } = await run(cwd, 'init', '--explore')
    const settings = JSON.parse(readFileSync(join(cwd, '.radical/crucible/crucible.json'), 'utf8'))
    expect(settings.explore.serve).toEqual([{ cwd: '.', command: ['env', 'PORT={port}', 'pnpm', 'run', 'start'] }])
    // No build script and the start script's port are to check, not missing.
    expect(out).toContain('To check:\n  build: no build script, so a round builds nothing')
    expect(out).toContain('  serve: check that the start script listens on PORT')
    expect(out.slice(out.indexOf('Not found'), out.indexOf('To check:'))).not.toContain('serve:')
  })
})

describe('radical crucible status', () => {
  it('names the fuzz files and the one missing, counts the findings by status and lists the open ones', async () => {
    const cwd = await repository({
      '.radical/crucible/crucible.json': JSON.stringify({ findings: '.radical/crucible/findings', fuzz: [{ file: 'tests/a.fuzz.test.mjs' }, { file: 'tests/gone.fuzz.test.mjs' }] }),
      'tests/a.fuzz.test.mjs': '',
      '.radical/crucible/suites/a.json': JSON.stringify({ suite: 'store', implementation: 'tests/a.fuzz.test.mjs', worlds: [{ name: 'w', seed: 1, runs: 1, length: 1 }], actions: [{ name: 'add', weight: 1 }, { name: 'drop', weight: 1 }], rules: [{ name: 'r' }] }),
      '.radical/crucible/suites/b.json': JSON.stringify({ suite: 'broken', worlds: [{ name: 'w', seed: 1, runs: 1, length: 1 }], actions: [{ name: 'add', weight: 1 }], rules: [{ name: 'r' }] }),
      '.radical/crucible/rounds/round-1-2/round.json': JSON.stringify({ commit: 'abc1234', created: '2026-12-01T10:00:00Z' }),
      '.radical/crucible/rounds/round-3-4/round.json': JSON.stringify({ commit: 'def5678', created: '2026-12-03T10:00:00Z' }),
    })
    const findings = join(cwd, '.radical/crucible/findings')
    const finding = (id: string, status: 'open' | 'hardened' | 'fixed', title: string) =>
      writeFinding(findings, { id, title, source: 'fuzz', status, rule: 'r', signature: 's', found: '2026-12-01', steps: [], detail: '' })
    finding('F-0001', 'open', 'The total drifts')
    finding('F-0002', 'hardened', 'A room booked twice')
    finding('F-0003', 'fixed', 'A day out of order')
    finding('F-0004', 'open', 'Unknown room booked')

    const { code, out } = await run(cwd, 'status')
    expect(code).toBe(0)
    expect(out).toContain('Settings: .radical/crucible/crucible.json')
    expect(out).toContain('  tests/a.fuzz.test.mjs\n')
    expect(out).toContain('  tests/gone.fuzz.test.mjs  ✖ missing')
    expect(out).toContain('Findings: 2 open, 0 question, 1 hardened, 1 fixed, 0 intended')
    expect(out).toContain('  F-0001  The total drifts (fuzz)')
    expect(out).toContain('  F-0004  Unknown room booked (fuzz)')
    expect(out).toContain('Last round: round-3-4 at def5678, 2026-12-03')
    expect(out).toContain('Explore settings: none (radical crucible init --explore)')
    expect(out).toContain('Suites (2):\n  store: 1 world, 2 actions, 1 rule (.radical/crucible/suites/a.json) → tests/a.fuzz.test.mjs\n  .radical/crucible/suites/b.json  ✖ .radical/crucible/suites/b.json: "implementation" names no file.')

    const json = await run(cwd, 'status', '--json')
    expect(json.code).toBe(0)
    const status = JSON.parse(json.out)
    expect(status.findings).toEqual({ open: 2, question: 0, hardened: 1, fixed: 1, intended: 0 })
    expect(status.fuzz).toEqual([{ file: 'tests/a.fuzz.test.mjs', exists: true }, { file: 'tests/gone.fuzz.test.mjs', exists: false }])
    expect(status.open.map((f: { id: string }) => f.id)).toEqual(['F-0001', 'F-0004'])
    expect(status.explore).toBe(false)
  })

  it('exits 2 in a repository without Crucible settings, and says how to set it up', async () => {
    const cwd = await repository()
    const { code, out } = await run(cwd, 'status')
    expect(code).toBe(2)
    expect(out).toContain('radical crucible init')
    const json = await run(cwd, 'status', '--json')
    expect(json.code).toBe(2)
    expect(JSON.parse(json.out).settings).toBeNull()
  })
})

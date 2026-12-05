import { afterEach, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeFinding } from '@radical/crucible/findings'
import { FolderModel } from './folderModel'
import { crucibleArgs } from './crucible'
import { toolAnnotations } from './annotations'

const here = dirname(fileURLToPath(import.meta.url))
const workspaceRoot = resolve(here, '../../..')
const dirs: string[] = []
const models: FolderModel[] = []
afterEach(async () => {
  for (const m of models.splice(0)) await m.close()
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true })
})

/** A repository with a model, inside this workspace so that its fuzz file
 *  resolves the engine; its own `radical` runs the CLI from its sources. */
async function repository(crucible: boolean, fuzzFile = ''): Promise<{ root: string; model: FolderModel }> {
  const root = await mkdtemp(join(here, '..', '.crucible-mcp-'))
  dirs.push(root)
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: root })
  // An empty folder: the server makes a new model in it.
  const modelDir = join(root, '.radical', 'model')
  await mkdir(modelDir, { recursive: true })
  await mkdir(join(root, 'node_modules', '.bin'), { recursive: true })
  const bin = join(root, 'node_modules', '.bin', 'radical')
  await writeFile(bin, `#!/bin/sh\nexec "${join(workspaceRoot, 'node_modules/.bin/tsx')}" "${join(workspaceRoot, 'apps/cli/src/index.ts')}" "$@"\n`)
  chmodSync(bin, 0o755)
  await symlink(join(workspaceRoot, 'node_modules/.bin/vitest'), join(root, 'node_modules', '.bin', 'vitest'))
  if (crucible) {
    await mkdir(join(root, '.radical', 'crucible'), { recursive: true })
    await writeFile(join(root, '.radical', 'crucible', 'crucible.json'), JSON.stringify({
      findings: '.radical/crucible/findings',
      fuzz: [{ file: 'tests/counter.fuzz.test.ts', cwd: '.', command: [join(root, 'node_modules/.bin/vitest'), 'run', 'tests/counter.fuzz.test.ts', '--root', root] }],
    }))
    if (fuzzFile) {
      await mkdir(join(root, 'tests'), { recursive: true })
      await writeFile(join(root, 'tests', 'counter.fuzz.test.ts'), fuzzFile)
    }
  }
  const model = await FolderModel.open(modelDir)
  models.push(model)
  return { root, model }
}

/** A counter whose limit is not kept: its rule breaks after a few adds. */
const BROKEN = `import { fc } from '@radical/crucible'
import { fuzzSuite } from '@radical/crucible/vitest'
fuzzSuite({
  name: 'counter',
  file: 'tests/counter.fuzz.test.ts',
  rules: ['withinLimit'],
  actions: fc.record({ by: fc.integer({ min: 1, max: 9 }) }),
  worlds: { zero: { seed: 7, runs: 50, maxLength: 10 } },
  prepare: () => null,
  start: () => ({ n: 0 }),
  step(run: { n: number }, action: { by: number }, ctx) {
    ctx.actions.push(action)
    run.n += action.by
    ctx.trace.push('to ' + run.n)
    if (run.n > 20) ctx.fail({ rule: 'withinLimit', detail: run.n + ' is past 20', differences: [] })
  },
}, { title: 'counter' })
`

describe('Radical Crucible over MCP', () => {
  it('runs radical fuzz with the survey and radical harden, and returns what each printed and its exit status', async () => {
    const { root, model } = await repository(true, BROKEN)
    const fuzz = await model.call('crucible_fuzz', { survey: true })
    expect(fuzz.ok).toBe(true)
    expect(fuzz.text).toMatch(/^\$ radical fuzz --survey\n\(exit 1\)\n/)
    expect(fuzz.text).toContain('F-0001')
    const findingFile = join(root, '.radical/crucible/findings/F-0001.md')
    expect(existsSync(findingFile)).toBe(true)

    const read = await model.call('crucible_finding', { id: 'F-0001' })
    expect(read.text).toContain('rule: "withinLimit"')

    const harden = await model.call('crucible_harden', { finding: 'F-0001' })
    expect(harden.text).toMatch(/^\$ radical harden F-0001\n\(exit 0\)\n/)
    expect(harden.ok).toBe(true)
    expect(readFileSync(findingFile, 'utf8')).toContain('status: "hardened"')
  }, 120_000)

  it('refuses a second Crucible command in the same repository while the first runs', async () => {
    const { model } = await repository(true, BROKEN)
    const [first, second] = await Promise.all([model.call('crucible_fuzz', {}), model.call('crucible_fuzz', {})])
    expect(first.text).toMatch(/^\$ radical fuzz\n\(exit 1\)/)
    expect(second.ok).toBe(false)
    expect(second.text).toContain('Another Crucible command runs in this repository now')
  }, 120_000)

  it('crucible_start says where the repository stands and gives the steps of a cycle, the agent steps marked', async () => {
    const { root, model } = await repository(true)
    const findings = join(root, '.radical/crucible/findings')
    const add = (id: string, status: 'open' | 'hardened', title: string) =>
      writeFinding(findings, { id, title, source: 'fuzz', status, rule: 'r', signature: 's', found: '2026-12-04', steps: [], detail: '' })
    add('F-0001', 'open', 'The total drifts')
    add('F-0002', 'open', 'A room booked twice')
    add('F-0003', 'hardened', 'A day out of order')
    const started = await model.call('crucible_start', {})
    expect(started.ok).toBe(true)
    expect(started.text).toContain('Findings: 2 open, 0 question, 1 hardened, 0 fixed, 0 intended')
    expect(started.text).toContain('  F-0001  The total drifts (fuzz)')
    expect(started.text).toContain('  F-0002  A room booked twice (fuzz)')
    expect(started.text).toContain('3. Explore (an agent step, optional)')
    expect(started.text).toContain('Change the spec first')
    expect(started.text).toContain('Explore settings: none (crucible_init with explore: true, before step 3)')
    expect(started.text).toContain('5. Fix (an agent step)')

    const bare = await repository(false)
    const none = await bare.model.call('crucible_start', {})
    expect(none.ok).toBe(true)
    expect(none.text).toContain('Crucible is not set up in this repository: call crucible_init')
  }, 120_000)

  it('turns each tool\'s arguments into the radical command line, and refuses a call that lacks what it needs', () => {
    expect(crucibleArgs('crucible_fuzz', { plan: 'night', survey: true, world: 'zero' })).toEqual(['fuzz', 'night', '--survey', '--world', 'zero'])
    expect(crucibleArgs('crucible_fuzz', { replay: 'F-0003' })).toEqual(['fuzz', '--replay', 'F-0003'])
    expect(crucibleArgs('crucible_init', { explore: true })).toEqual(['crucible', 'init', '--explore'])
    expect(crucibleArgs('crucible_init', { file: 'spec/a.fuzz.test.mjs' })).toEqual(['crucible', 'init', '--file', 'spec/a.fuzz.test.mjs'])
    expect(crucibleArgs('crucible_harden', { gate: true, test: 'tests/a.test.ts › adds', runs: 3 })).toEqual(['harden', '--gate', '--test', 'tests/a.test.ts › adds', '--runs', '3'])
    expect(crucibleArgs('crucible_harden', { finding: 'F-0002', scenario: 'Day listed in order' })).toEqual(['harden', 'F-0002', '--scenario', 'Day listed in order'])
    expect(crucibleArgs('crucible_explore_prepare', { runs: 2, areas: ['booking', 'listing'] })).toEqual(['explore', 'prepare', '--runs', '2', '--areas', 'booking;listing'])
    expect(crucibleArgs('crucible_harden', { gate: true })).toMatch(/needs a finding or a test/)
    expect(crucibleArgs('crucible_explore_verify', { run: 3, scripts: [] })).toMatch(/at least one script/)
    expect(toolAnnotations('crucible_start')).toMatchObject({ title: 'Radical Crucible: start', readOnlyHint: true })
    expect(toolAnnotations('crucible_fuzz').readOnlyHint).toBe(false)
  })
})

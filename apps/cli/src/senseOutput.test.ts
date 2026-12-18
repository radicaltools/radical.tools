import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { C4Node, C4Relation } from '@radical/common/c4'
import { serializeToMdFolder } from '@radical/common/formats/mdFolder'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import { main } from './cli'

// What a sensor runs is seen beforehand, and what it prints is not shown
// (ADR What a sensor prints is not shown).

const dirs: string[] = []
afterEach(async () => { vi.restoreAllMocks(); await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))) })

const SECRET = 'db_password: hunter2'

const node = (id: string, type: string, label: string, props: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label, x: 0, y: 0, width: 180, height: 52, collapsed: false, ...props }) as unknown as C4Node
const relation = (id: string, relationType: string, sourceId: string, targetId: string): C4Relation => ({ id, relationType, sourceId, targetId }) as unknown as C4Relation

/** A repository whose model has a decision on `hosts` containers, kept by a
 *  fitness function its sensor drift measures after a deployment. */
async function repository({ script = '', hosts = 3, metrics = 'drift.exit_code == 0', more = [] as C4Node[] } = {}): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), 'radical-sense-output-'))
  dirs.push(cwd)
  const names = ['Web host', 'Data host', 'Mail host'].slice(0, hosts)
  const files = serializeToMdFolder({
    metamodel: builtInGovernanceMetamodel(),
    nodes: [
      node('adr', 'adr', 'Hosts as the playbook has them', { status: 'accepted' }),
      node('ff', 'fitness-fn', 'No drift', { cadence: 'triggered', trigger: 'deploy', invocation: 'automated', measure: 'drift', metrics }),
      ...names.map((name, i) => node(`h${i}`, 'container', name)), ...more,
    ],
    relations: [relation('i', 'implements', 'ff', 'adr'), ...names.map((_, i) => relation(`c${i}`, 'constrains', 'adr', `h${i}`))],
  }, 'Test')
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(cwd, 'model', path)), { recursive: true })
    await writeFile(join(cwd, 'model', path), content)
  }
  await mkdir(join(cwd, '.radical', 'sensors'), { recursive: true })
  await writeFile(join(cwd, '.radical', 'sensors', 'sensors.json'), JSON.stringify({ sensors: { drift: { command: 'node drift.cjs --check' } } }))
  await writeFile(join(cwd, 'drift.cjs'), script)
  return cwd
}

const PRINTS = `console.log('${SECRET}'); console.error('stderr ${SECRET}');`

/** Runs the CLI; `shown` is all it wrote, to its own outputs and to the process's. */
async function run(cwd: string, ...args: string[]): Promise<{ code: number; out: string; err: string; shown: string }> {
  let out = ''
  let err = ''
  let direct = ''
  const catching = (chunk: unknown): boolean => { direct += String(chunk); return true }
  const spies = [vi.spyOn(process.stdout, 'write').mockImplementation(catching as never), vi.spyOn(process.stderr, 'write').mockImplementation(catching as never)]
  const code = await main(args, { cwd, out: (t) => { out += t + '\n' }, err: (t) => { err += t + '\n' } })
  spies.forEach((s) => s.mockRestore())
  return { code, out, err, shown: out + err + direct }
}

const senseRun = (cwd: string, ...more: string[]) => run(cwd, 'sense', 'run', '--trigger', 'deploy', '--folder', 'model', ...more)

describe('what a sensor prints', () => {
  it('is not shown, and an exit with an error is said', async () => {
    const cwd = await repository({ script: `${PRINTS} process.exitCode = 2`, hosts: 1 })
    const result = await senseRun(cwd, '--out', 'metrics')
    expect(result.code).toBe(0)
    expect(result.out).toContain('drift.exit_code 2')
    expect(result.err).toBe('No drift for Web host: node exited with 2; what it printed is not shown, as it may hold secrets (--log keeps it in a file).\n')
    expect(result.shown).not.toContain(SECRET)
    for (const file of await readdir(join(cwd, 'metrics'))) expect(await readFile(join(cwd, 'metrics', file), 'utf8')).not.toContain(SECRET)
  })

  it('goes to a file a run in the directory --log names, the latest run only', async () => {
    const cwd = await repository({ script: PRINTS, hosts: 2 })
    for (let i = 0; i < 2; i++) {
      const result = await senseRun(cwd, '--out', 'metrics', '--log', 'logs')
      expect(result.code).toBe(0)
      expect(result.shown).not.toContain(SECRET)
    }
    expect((await readdir(join(cwd, 'logs'))).sort()).toEqual(['no-drift-data-host.log', 'no-drift-web-host.log'])
    expect((await readFile(join(cwd, 'logs/no-drift-web-host.log'), 'utf8')).trim().split(/\r?\n/).sort()).toEqual([SECRET, `stderr ${SECRET}`])
    if (process.platform !== 'win32') expect((await stat(join(cwd, 'logs/no-drift-web-host.log'))).mode & 0o077).toBe(0)
  })

  it('is held back by every adapter that runs a command, also by hand', async () => {
    const cwd = await repository({ script: PRINTS })
    const command = await run(cwd, 'sense', 'command', '--name', 'drift', '--out', 'one.json', '--log', 'one.log', '--', process.execPath, 'drift.cjs')
    expect(command.code).toBe(0)
    expect(await readFile(join(cwd, 'one.log'), 'utf8')).toContain(SECRET)
    const machine = await run(cwd, 'sense', 'machine', '--reference', '--runs', '1', '--work', 'node drift.cjs', '--out', 'machine.json')
    expect(machine.code).toBe(0)
    // Writes no metrics: the line says why it measured nothing, not what was printed.
    const playwright = await run(cwd, 'sense', 'playwright', 'a.spec.ts', '--runner', 'node drift.cjs', '--out', 'pw.json')
    expect(playwright.code).toBe(2)
    expect(playwright.err).toContain('wrote no radical-metrics/1 file')
    for (const result of [command, machine, playwright]) expect(result.shown).not.toContain(SECRET)
  })
})

describe('radical sense run --dry-run', () => {
  it('shows each command, the file that names it and the elements it runs for, and runs nothing', async () => {
    const cwd = await repository({ script: "require('fs').writeFileSync('ran.txt', '')" })
    // --out is not needed: nothing is written.
    const result = await senseRun(cwd, '--dry-run', '--log', 'logs')
    expect(result.code).toBe(0)
    expect(result.err).toBe('')
    expect(result.out).toContain('would make 3 runs for 1 fitness function. Nothing was run.')
    expect(result.out).toContain('node drift.cjs --check --context <json>')
    expect(result.out).toContain(join(cwd, '.radical', 'sensors', 'sensors.json'))
    expect(result.out).toContain('3, once for each element its ADR constrains')
    for (const host of ['Web host', 'Data host', 'Mail host']) expect(result.out).toContain(`${host} (container)`)
    expect(result.out).toMatch(/--context \{"fitnessFunction":.*"label":"Web host"/)
    expect(result.out).toContain('drift.exit_code, drift.duration, and what it writes to metricsOut')
    expect(result.out).toContain('judged by  drift.exit_code == 0')
    expect((await readdir(cwd)).sort()).toEqual(['.radical', 'drift.cjs', 'model'])
  })

  it('shows the very command a run starts', async () => {
    const cwd = await repository({ script: "require('fs').writeFileSync('args.json', JSON.stringify(process.argv.slice(2)))", hosts: 1 })
    const dry = await senseRun(cwd, '--dry-run', '--out', 'metrics')
    await senseRun(cwd, '--out', 'metrics')
    const [flag, option, context] = JSON.parse(await readFile(join(cwd, 'args.json'), 'utf8')) as string[]
    expect([flag, option]).toEqual(['--check', '--context'])
    expect(dry.out).toContain(`--context ${context}`)
  })

  it('says which line cannot run, and exits 2 as the run would', async () => {
    const cwd = await repository({ more: [
      node('k6', 'fitness-fn', 'Load', { cadence: 'triggered', trigger: 'deploy', invocation: 'automated', measure: 'k6 load.js' }),
      node('own', 'fitness-fn', 'Workspaces', { cadence: 'triggered', trigger: 'deploy', invocation: 'automated', measure: 'command --name workspaces -- node "check all.mjs"' }),
    ] })
    const result = await senseRun(cwd, '--dry-run')
    expect(result.code).toBe(2)
    expect(result.out).toMatch(/Load: k6 load\.js\n {2}cannot run no sensor k6,/)
    expect(result.out).toContain("radical sense command --name workspaces -- node 'check all.mjs'")
    expect(result.out).toContain('workspaces.exit_code, workspaces.duration')
  })
})

describe('what a run says it did not measure', () => {
  it('names a condition whose metric its sensor does not measure, and leaves the exit status', async () => {
    const cwd = await repository({ hosts: 2, metrics: 'ansible_changed == 0\ndrift.exit_code == 0\ndrift.duration{env=prod} <= 60 s' })
    const result = await senseRun(cwd, '--out', 'metrics')
    expect(result.code).toBe(0)
    expect(result.err.trim().split('\n')).toEqual([
      'No drift: nothing this run measured matches ansible_changed == 0; its sensors measured drift.duration, drift.exit_code. Unless another job measures it, the condition is never judged.',
      'No drift: nothing this run measured matches drift.duration{env=prod} <= 60 s; drift.duration was measured with other labels. Unless another job measures it, the condition is never judged.',
    ])
  })

  it('leaves the conditions of a fitness function another job measures in part', async () => {
    const other = node('ff2', 'fitness-fn', 'Both', { cadence: 'triggered', trigger: 'deploy', invocation: 'automated', measure: 'drift\ncommand --name own -- node -v', metrics: 'own.exit_code == 0' })
    const cwd = await repository({ hosts: 1, more: [other] })
    const part = await senseRun(cwd, '--out', 'metrics', '--only', 'drift')
    expect(part).toMatchObject({ code: 0, err: '' })
    expect((await senseRun(cwd, '--dry-run', '--except', 'drift')).out).toContain('would make 1 run for 1 fitness function.')
  })

  it('counts what the sensor writes itself, and leaves tests and reviews alone', async () => {
    const script = `const c = JSON.parse(process.argv[process.argv.indexOf('--context') + 1]);
      require('fs').writeFileSync(c.metricsOut, JSON.stringify({ format: 'radical-metrics', version: 1, source: 'drift', at: '2026-12-18T10:00:00Z', measurements: [{ metric: 'ansible_changed', value: 0 }] }))`
    const cwd = await repository({ script, metrics: 'ansible_changed == 0\ntest(a.test.ts › b) passed\nreview(Hosts) passed' })
    expect((await senseRun(cwd, '--out', 'metrics')).err).toBe('')
  })

  it('names the other events, and the continual and temporal ones sense run leaves out', async () => {
    const automated = { invocation: 'automated', measure: 'command -- node -v' }
    const cwd = await repository({ more: [
      node('n', 'fitness-fn', 'Night', { ...automated, cadence: 'triggered', trigger: 'nightly' }),
      node('c', 'fitness-fn', 'Uptime', { ...automated, cadence: 'continual' }),
      node('t', 'fitness-fn', 'Certificates', { ...automated, cadence: 'temporal', every: '90d' }),
    ] })
    const result = await run(cwd, 'sense', 'run', '--trigger', 'weekly', '--folder', 'model', '--out', 'metrics')
    expect(result).toMatchObject({ code: 0, err: '' })
    expect(result.out.trim()).toBe('No automated fitness function triggered on weekly has a measure. Others are triggered on deploy, nightly. 2 are continual or temporal: sense run runs only triggered ones, so measure them with radical sense <adapter>.')
  })
})

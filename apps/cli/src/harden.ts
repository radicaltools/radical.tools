import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { testIdParts } from '@radical/common/check'
import { findingTestName, readFindings, writeFinding, type Finding } from '@radical/crucible/findings'
import type { Io } from './check'
import { crucibleConfig } from './modelFolder'
import { verifyCommand } from './verify'

export const HARDEN_USAGE = `Usage: radical harden <finding> [--scenario <name>]
       radical harden --gate (<finding> | --test "<file> › <name>") [options]

Turns a finding into a test bound to the model (Radical Crucible).

  <finding>           a finding of the findings folder (F-0003): a fuzz
                      finding is hardened by its own steps, replayed as the
                      test "<fuzz file> › <id> stays fixed: <title>"; the
                      finding is marked hardened with that test
  --scenario <name>   the scenario the test proves, kept in the finding; the
                      test is bound to it in the repository's
                      .radical/radical.json (radical verify)

  --gate              checks a test before it is bound: with the source files
                      changed since the base set back to it, it must fail;
                      with them put back, it must pass; and it must pass
                      several runs at once. The working tree is left as it was,
                      also when the gate is interrupted (Ctrl+C, kill)
  --test "<f> › <n>"  the test to gate: a file from the repository's root
                      (where .radical/ is), and the test's title (its describe blocks too:
                      "<file> › <describe> › <name>")
  --base <ref>        the commit without the fix (default: the merge base
                      with origin/main, else main)
  --runs <n>          runs at once for the flakiness check (default 5)
  --config <file>     the Crucible settings (default: .radical/crucible/crucible.json)

A test runs through the runner crucible.json gives for its folder
("runners": [{ "files": "apps/e2e/", "cwd": "apps/e2e",
"command": ["npx", "playwright", "test", "{file}", "-g", "{name}"] }]),
else with npx vitest run {file} -t {name} in the file's package. A runner's
"build" (commands run from the repository's root) is made before the run
without the fix and before the run with it, for a test of a build; its
"repeat" (with {runs}) makes the runs at once one run, for a runner whose
runs cannot go side by side (fixed ports). Tests, findings and
crucible.json are not set back.

Exit status: 0 done (the gate passed), 1 the gate failed, 2 radical harden
could not run or was interrupted.`

interface Runner {
  files: string
  cwd?: string
  command: string[]
  /** Made before the run without the fix and before the run with it. */
  build?: string[][]
  /** One run that is the runs at once ({runs} the number). */
  repeat?: string[]
}

interface HardenConfig {
  findings: string
  fuzz: { file: string; cwd?: string; command?: string[] }[]
  runners: Runner[]
}

/** What a gated test runs: a command in a folder, what it is built with
 *  first, and the one run that is its runs at once, if it has those. */
interface TestRun {
  label: string
  command: string
  args: string[]
  cwd: string
  build?: { command: string; args: string[]; cwd: string }[]
  repeat?: { command: string; args: string[] }
}

/** Whether a run's output counts its tests: Vitest, Playwright and Jest do;
 *  a runner of the project's own may print anything. */
const countsTests = (run: { command: string; args: string[] }): boolean =>
  [run.command, ...run.args].some((part) => /(^|[\\/\s-])(vitest|playwright|jest)(\.[cm]?js)?(\s|$)/.test(part))

/** Files the gate never sets back: tests, findings, Crucible's settings. */
const NOT_A_FIX = /(^|\/)(tests?|__tests__|e2e)\/|\.(test|spec)\.[cm]?[jt]sx?$|^crucible\/|^crucible\.json$|^\.radical\/crucible(\.json$|\/)/

function readConfig(file: string, findings: string): HardenConfig | string {
  if (!existsSync(file)) return { findings, fuzz: [], runners: [] }
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<HardenConfig>
    return {
      findings: typeof raw.findings === 'string' ? raw.findings : findings,
      fuzz: Array.isArray(raw.fuzz) ? raw.fuzz : [],
      runners: Array.isArray(raw.runners) ? raw.runners.filter((r) => r && typeof r.files === 'string' && Array.isArray(r.command) && r.command.length > 0
        && (r.build === undefined || (Array.isArray(r.build) && r.build.every((b) => Array.isArray(b) && b.length > 0)))
        && (r.repeat === undefined || (Array.isArray(r.repeat) && r.repeat.length > 0))) : [],
    }
  } catch (error) {
    return `${file} is no JSON: ${(error as Error).message}`
  }
}

/** Runs `radical harden` with `args` (after the command name); returns the exit status. */
export async function hardenCommand(args: string[], io: Io): Promise<number> {
  let parsed
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        scenario: { type: 'string' },
        gate: { type: 'boolean', default: false },
        test: { type: 'string' },
        base: { type: 'string' },
        runs: { type: 'string', default: '5' },
        config: { type: 'string' },
        help: { type: 'boolean', short: 'h', default: false },
      },
    })
  } catch (error) {
    io.err(`${(error as Error).message}\n\n${HARDEN_USAGE}`)
    return 2
  }
  const { values, positionals } = parsed
  if (values.help) { io.out(HARDEN_USAGE); return 0 }
  const id = positionals[0]
  const runs = Number(values.runs)
  if (positionals.length > 1 || (!id && !(values.gate && values.test)) || (id && values.test) || (values.test && !values.gate) || !Number.isInteger(runs) || runs < 1) {
    io.err(HARDEN_USAGE)
    return 2
  }
  const { file: configFile, root, findings } = await crucibleConfig(values.config, io.cwd)
  const config = readConfig(configFile, findings)
  if (typeof config === 'string') { io.err(config); return 2 }
  const findingsDir = resolve(root, config.findings)

  let finding: Finding | undefined
  if (id) {
    finding = readFindings(findingsDir).find((f) => f.id === id)
    if (!finding) { io.err(`No finding ${id} in ${relative(io.cwd, findingsDir) || '.'}.`); return 2 }
    if (!Array.isArray(finding.sequence) || !finding.file || !finding.world) {
      io.err(`Finding ${id} has no steps to replay (a fuzz finding has its file, world and sequence): write its test by hand, then gate it with --test.`)
      return 2
    }
  }

  if (!values.gate) {
    const test = `${finding!.file} › ${findingTestName(finding!)}`
    writeFinding(findingsDir, { ...finding!, status: 'hardened', test, ...(values.scenario ? { scenario: values.scenario } : {}) })
    io.out(`${finding!.id} is hardened: its fuzz file replays its steps as`)
    io.out(`  ${test}`)
    const bind = `radical verify "${values.scenario ?? '<scenario>'}" --test "${test}"`
    if (!values.scenario) { io.out(`Bind it to the scenario it proves: ${bind}`); return 0 }
    // Bound to the scenario in .radical/radical.json where the model has it.
    const said: string[] = []
    const bound = await verifyCommand([values.scenario, '--test', test], { ...io, cwd: root, out: (t) => said.push(t), err: (t) => said.push(t) })
    io.out(bound === 0 ? said.join('\n') : `Not bound to scenario "${values.scenario}" (${said[0]?.split('\n')[0] ?? 'no model'}): ${bind}`)
    return 0
  }

  // The gate.
  const run = finding ? findingRun(finding, config, root) : testRun(values.test!, config, root)
  if (typeof run === 'string') { io.err(run); return 2 }
  const top = git(root, ['rev-parse', '--show-toplevel']).stdout?.trim()
  if (!top) { io.err(`${root} is not in a git repository: the gate sets files back to a commit.`); return 2 }
  const base = values.base ?? mergeBase(top)
  if (!base) { io.err('No base commit: give --base <ref>.'); return 2 }
  const changed = changedSources(top, base)
  if (typeof changed === 'string') { io.err(changed); return 2 }
  if (!changed.length) { io.err(`No source file changed since ${base}: no fix to set back.`); return 2 }

  io.out(`Gate for ${run.label}, base ${base}, ${changed.length} source file${changed.length === 1 ? '' : 's'} changed since:`)
  for (const f of changed) io.out(`  ${f}`)

  // Interrupted (Ctrl+C, kill, the terminal closed), Node would end without
  // running a finally: stop the tests, put the fix back, then end.
  let putBack: (() => void) | undefined
  const interrupted = (signal: NodeJS.Signals) => {
    for (const child of running) child.kill('SIGTERM')
    try {
      putBack?.()
      io.err(`Interrupted (${signal}): ${putBack ? 'the changed files are put back as they were.' : 'the working tree is as it was.'}`)
    } catch (error) {
      io.err(`Interrupted (${signal}): ${(error as Error).message}`)
    }
    process.exit(2)
  }
  const signals: NodeJS.Signals[] = ['SIGINT', 'SIGTERM', 'SIGHUP']
  for (const s of signals) process.on(s, interrupted)
  try {
    return await gate(run, runs, io, async () => {
      putBack = setBack(top, base, changed)
      try {
        if (!await build(run, 'without the fix', io)) return BUILD_FAILED
        return await runCase(run, io)
      } finally {
        const done = putBack
        putBack = undefined
        done()
      }
    })
  } finally {
    for (const s of signals) process.off(s, interrupted)
  }
}

/** The gate's three steps, the first run by `withoutFix`. */
async function gate(run: TestRun, runs: number, io: Io, withoutFix: () => Promise<number>): Promise<number> {
  const without = await withoutFix()
  if (without === BUILD_FAILED) return 2
  if (without === NOT_RUN) {
    io.out(`1. Without the fix: ${NOT_RUN_HELP}`)
    return 1
  }
  if (without === 0) {
    io.out('1. Without the fix: passed. ✖ The test does not fail without the fix, so it does not prove it.')
    return 1
  }
  io.out(`1. Without the fix: failed (exit ${without}), as it should.`)
  if (!await build(run, 'with the fix', io)) return 2
  const withFix = await runCase(run, io)
  if (withFix === NOT_RUN) {
    io.out(`2. With the fix: ${NOT_RUN_HELP}`)
    return 1
  }
  if (withFix !== 0) {
    io.out(`2. With the fix: failed (exit ${withFix}). ✖`)
    return 1
  }
  io.out('2. With the fix: passed.')
  if (run.repeat) {
    const code = await runCase({ ...run, ...run.repeat, args: run.repeat.args.map((a) => a.replace('{runs}', String(runs))) }, { ...io, out: () => {}, err: () => {} })
    if (code !== 0) {
      io.out(`3. ${runs} runs at once, as one run of the repeat command: failed (exit ${code}). ✖ The test is flaky under load.`)
      return 1
    }
    io.out(`3. ${runs} runs at once, as one run of the repeat command: passed.`)
    io.out('The gate passed.')
    return 0
  }
  const codes = await Promise.all(Array.from({ length: runs }, () => runCase(run, { ...io, out: () => {}, err: () => {} })))
  const failed = codes.filter((c) => c !== 0).length
  if (failed) {
    io.out(`3. ${runs} runs at once: ${failed} failed. ✖ The test is flaky under load.`)
    return 1
  }
  io.out(`3. ${runs} runs at once: all passed.`)
  io.out('The gate passed.')
  return 0
}

/** The run of a fuzz finding's test: its fuzz file's runner, its case only. */
function findingRun(finding: Finding, config: HardenConfig, root: string): TestRun | string {
  const entry = config.fuzz.find((e) => e.file === finding.file)
  if (!entry) return `Finding ${finding.id}'s fuzz file ${finding.file} is not in crucible.json.`
  if (entry.command) return `${finding.file} runs with a command of its own: gate its case with --test "${finding.file} › ${findingTestName(finding)}" and a runner for it.`
  const cwd = resolve(root, entry.cwd ?? '.')
  return { label: findingTestName(finding), command: 'npx', args: ['vitest', 'run', relative(cwd, resolve(root, entry.file)), '-t', escapeRegExp(findingTestName(finding))], cwd }
}

/** The run of "<file> › <name>": the runner crucible.json gives for the
 *  file's folder, else Vitest in the file's package. */
function testRun(spec: string, config: HardenConfig, root: string): TestRun | string {
  // Written with › or, as Vitest prints it, with >.
  const [file, ...titles] = testIdParts(spec)
  if (!titles.length) return `--test takes "<file> › <name>", not "${spec}".`
  // Vitest's -t and Playwright's -g match the title with its describe
  // blocks joined by spaces.
  const name = titles.map((part) => escapeRegExp(part)).join(' ')
  if (!existsSync(resolve(root, file))) return `No test file ${file}.`
  const runner = config.runners.find((r) => file.startsWith(r.files))
  if (runner) {
    const cwd = resolve(root, runner.cwd ?? '.')
    const rel = relative(cwd, resolve(root, file))
    const fill = (part: string) => part.replace('{file}', rel).replace('{name}', name)
    return {
      label: spec, command: runner.command[0], args: runner.command.slice(1).map(fill), cwd,
      build: runner.build?.map((b) => ({ command: b[0], args: b.slice(1), cwd: root })),
      repeat: runner.repeat && { command: runner.repeat[0], args: runner.repeat.slice(1).map(fill) },
    }
  }
  let dir = dirname(resolve(root, file))
  while (dir.startsWith(root) && !existsSync(join(dir, 'package.json'))) dir = dirname(dir)
  if (!existsSync(join(dir, 'package.json'))) return `No package.json above ${file}: give a runner for it in crucible.json.`
  return { label: spec, command: 'npx', args: ['vitest', 'run', relative(dir, resolve(root, file)), '-t', name], cwd: dir }
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const git = (root: string, args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf8' })

function mergeBase(root: string): string | undefined {
  for (const ref of ['origin/main', 'main']) {
    const r = git(root, ['merge-base', 'HEAD', ref])
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim().slice(0, 12)
  }
  return undefined
}

/** The source files that differ from `base` in the working tree (changed,
 *  added, deleted, or new and not ignored), tests and findings left out. */
function changedSources(root: string, base: string): string[] | string {
  const diff = git(root, ['diff', '--name-only', base, '--'])
  if (diff.status !== 0) return `git diff ${base} failed: ${diff.stderr.trim()}`
  const untracked = git(root, ['ls-files', '--others', '--exclude-standard'])
  const all = [...diff.stdout.split('\n'), ...untracked.stdout.split('\n')].map((l) => l.trim()).filter(Boolean)
  return [...new Set(all)].filter((f) => !NOT_A_FIX.test(f)).sort()
}

/** Sets `files` as they are at `base` (a file the base has not is taken
 *  away), and returns what puts every one back as it was, once. Copies,
 *  never git stash; when a copy cannot be put back, the error names the
 *  folder that keeps them. */
function setBack(root: string, base: string, files: string[]): () => void {
  const saved = mkdtempSync(join(tmpdir(), 'radical-harden-'))
  const had = new Set<string>()
  let back = false
  const putBack = () => {
    if (back) return
    back = true
    const failed: string[] = []
    for (const f of files) {
      try {
        if (had.has(f)) {
          mkdirSync(dirname(join(root, f)), { recursive: true })
          copyFileSync(join(saved, f), join(root, f))
        } else {
          rmSync(join(root, f), { force: true })
        }
      } catch (error) {
        failed.push(`${f} (${(error as Error).message})`)
      }
    }
    if (failed.length) throw new Error(`could not put back ${failed.join(', ')}: the copies of the changed files are in ${saved}.`)
    rmSync(saved, { recursive: true, force: true })
  }
  try {
    for (const f of files) {
      if (!existsSync(join(root, f))) continue
      mkdirSync(dirname(join(saved, f)), { recursive: true })
      copyFileSync(join(root, f), join(saved, f))
      had.add(f)
    }
    for (const f of files) {
      const show = spawnSync('git', ['show', `${base}:${f}`], { cwd: root, maxBuffer: 256 * 1024 * 1024 })
      if (show.status === 0) {
        mkdirSync(dirname(join(root, f)), { recursive: true })
        writeFileSync(join(root, f), show.stdout)
      } else {
        rmSync(join(root, f), { force: true })
      }
    }
  } catch (error) {
    putBack()
    throw error
  }
  return putBack
}

/** What the run without the fix returns when its build failed. */
const BUILD_FAILED = -1
/** A run in which no test ran: no test has the name, or it was skipped. */
const NOT_RUN = -2

/** Whether a test runner's output says a test ran ("1 passed", "2 failed",
 *  as Vitest, Playwright and Jest count them). A run that found no test, or
 *  skipped every one, says neither, whatever its exit status. */
export function testRan(output: string): boolean {
  // eslint-disable-next-line no-control-regex
  return /\b[1-9]\d* (passed|failed)\b/.test(output.replace(/\x1b\[[0-9;]*m/g, ''))
}

/** Runs the test like runTest; NOT_RUN when a runner that counts its tests
 *  says none ran. */
async function runCase(run: TestRun, io: Io): Promise<number> {
  let printed = ''
  const code = await runTest(run, {
    ...io,
    out: (t) => { printed += `${t}\n`; io.out(t) },
    err: (t) => { printed += `${t}\n`; io.err(t) },
  })
  return !countsTests(run) || testRan(printed) ? code : NOT_RUN
}

const NOT_RUN_HELP = 'no test of that name ran (none has the name, or it was skipped). ✖ Check the name: a fuzz finding\'s case is there only when its fuzz file replays the project\'s findings.'

/** Makes the run's build, if it has one, saying so; false when a step
 *  fails, with the end of what it printed. */
async function build(run: TestRun, stage: string, io: Io): Promise<boolean> {
  for (const step of run.build ?? []) {
    const line = [step.command, ...step.args].join(' ')
    io.out(`Building ${stage}: ${line}`)
    let printed = ''
    const code = await runTest({ label: line, ...step }, { ...io, out: (t) => { printed += t + '\n' }, err: (t) => { printed += t + '\n' } })
    if (code !== 0) {
      io.err(printed.split('\n').slice(-20).join('\n'))
      io.err(`The build ${stage} failed (exit ${code}): ${line}. The gate could not run.`)
      return false
    }
  }
  return true
}

/** The tests running now, stopped when the gate is interrupted. */
const running = new Set<ChildProcess>()

/** Runs the test, its output passed on; resolves with its exit status. */
function runTest(run: TestRun, io: Io): Promise<number> {
  return new Promise((done) => {
    const child = spawn(run.command, run.args, { cwd: run.cwd, shell: process.platform === 'win32' })
    running.add(child)
    child.on('close', () => running.delete(child))
    child.stdout.on('data', (d: Buffer) => { for (const line of d.toString().split('\n')) if (line.trim()) io.out(`    ${line}`) })
    child.stderr.on('data', (d: Buffer) => { for (const line of d.toString().split('\n')) if (line.trim()) io.err(`    ${line}`) })
    child.on('error', (error) => { io.err(`${run.command}: ${error.message}`); done(2) })
    child.on('close', (code) => done(code ?? 1))
  })
}

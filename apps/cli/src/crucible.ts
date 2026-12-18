// ─── radical crucible init | status ──────────────────────────────────────────
//
// Sets Radical Crucible up in a repository, and says where it stands. Both
// are plain file work with no network and no AI: the MCP server's
// crucible_start reads `status --json`, and crucible_init runs `init`.

import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { readFindings, type Finding, type FindingStatus } from '@radical/crucible/findings'
import { CRUCIBLE_FILE, CRUCIBLE_FINDINGS, CRUCIBLE_ROUNDS, repositoryRoot } from '@radical/node-files/repositoryLayout'
import { readSuiteSpecFiles } from '@radical/node-files/crucibleFiles'
import { CRUCIBLE_SUITES, parseSuiteSpec, type SuiteSpec } from '@radical/crucible/spec'
import type { Io } from './check'
import { crucibleConfig } from './modelFolder'
import { findExploreSettings } from './crucibleExplore'

export const CRUCIBLE_USAGE = `Usage: radical crucible init [--file <path>] [--explore]
       radical crucible status [--json]

Radical Crucible in this repository.

  init                sets it up: writes ${CRUCIBLE_FILE} (the findings
                      folder and one fuzz file), a suite's spec
                      (${CRUCIBLE_SUITES}/counter.json: an example world,
                      actions and rule), the fuzz file that implements it
                      (it passes; a TypeScript file where the repository has
                      a tsconfig.json), and the rounds folder in .gitignore.
                      A file that exists is kept as it is.
  --file <path>       the fuzz file to write (default:
                      tests/example.fuzz.test.ts or .mjs)
  --explore           also the "explore" settings of an exploration round
                      and the "runners" of radical harden, found from the
                      repository's files: the root package.json's scripts
                      and dependencies, the lockfile, the Vite and Playwright
                      configs, the brief and known-issue files, the model
                      folder. Added to settings that have none; it says
                      what each was found from, what it could not find,
                      and what to check (no build, a start script's port)
  status              the settings, each fuzz file and whether it exists, each
                      suite spec with its worlds, actions and rules, the
                      findings by status with the open ones, and the last
                      exploration round
  --json              status as JSON, for a program

Exit status: 0 done; 2 no settings (status) or a bad argument.`

const STATUSES: FindingStatus[] = ['open', 'question', 'hardened', 'fixed', 'intended']

/** Runs `radical crucible` with `args` (after the command name); returns the exit status. */
export async function crucibleCommand(args: string[], io: Io): Promise<number> {
  const [sub, ...rest] = args
  if (args.includes('--help') || args.includes('-h')) { io.out(CRUCIBLE_USAGE); return 0 }
  if (sub === 'init') return init(rest, io)
  if (sub === 'status') return status(rest, io)
  io.err(CRUCIBLE_USAGE)
  return 2
}

// ─── init ────────────────────────────────────────────────────────────────────

/** The text of the file at `path`, null when there is none. */
function textOf(path: string): string | null {
  try { return readFileSync(path, 'utf8') } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e }
}

/** Writes a file that is not there yet, its folder too; false, and the file
 *  as it is, when there is one. */
function writeNew(path: string, content: string): boolean {
  mkdirSync(dirname(path), { recursive: true })
  try { writeFileSync(path, content, { flag: 'wx' }); return true } catch (e) { if ((e as NodeJS.ErrnoException).code === 'EEXIST') return false; throw e }
}

async function init(args: string[], io: Io): Promise<number> {
  let values: { file?: string; explore?: boolean }
  try {
    ({ values } = parseArgs({ args, options: { file: { type: 'string' }, explore: { type: 'boolean' } }, strict: true }))
  } catch (error) {
    io.err(`${(error as Error).message}\n\n${CRUCIBLE_USAGE}`)
    return 2
  }
  const root = await repositoryRoot(io.cwd) ?? resolve(io.cwd)
  const typescript = existsSync(join(root, 'tsconfig.json'))
  const fuzzFile = values.file ?? `tests/example.fuzz.test.${typescript ? 'ts' : 'mjs'}`
  const say = (path: string, written: boolean) => io.out(`${written ? 'Wrote ' : 'Kept  '} ${path}${written ? '' : ' (it exists)'}`)

  // The settings: the findings folder and the fuzz file, and with --explore
  // what an exploration round and radical harden need, found from files.
  const settings = join(root, CRUCIBLE_FILE)
  const found = values.explore ? findExploreSettings(root) : undefined
  const exploreOf = (f: NonNullable<typeof found>) => ({ ...(f.runners.length ? { runners: f.runners } : {}), explore: f.explore })
  const kept = textOf(settings)
  if (kept !== null) {
    let raw: Record<string, unknown> | undefined
    try { raw = JSON.parse(kept) as Record<string, unknown> } catch { raw = undefined }
    if (!found) {
      say(CRUCIBLE_FILE, false)
    } else if (!raw || typeof raw !== 'object') {
      io.err(`${CRUCIBLE_FILE} is no JSON object: correct it, then run radical crucible init --explore again.`)
      return 2
    } else if (raw.explore !== undefined) {
      io.out(`Kept   ${CRUCIBLE_FILE} (it has explore settings)`)
    } else {
      // Added after the keys there are; runners that exist stay as they are.
      const added = { ...raw, ...(raw.runners === undefined && found.runners.length ? { runners: found.runners } : {}), explore: found.explore }
      writeFileSync(settings, `${JSON.stringify(added, null, 2)}\n`)
      io.out(`Added  explore settings to ${CRUCIBLE_FILE}`)
    }
  } else {
    mkdirSync(dirname(settings), { recursive: true })
    writeFileSync(settings, `${JSON.stringify({ findings: CRUCIBLE_FINDINGS, fuzz: [{ file: fuzzFile, cwd: '.' }], ...(found ? exploreOf(found) : {}) }, null, 2)}\n`)
    say(CRUCIBLE_FILE, true)
  }

  // The suite's spec: what it runs on, does and checks (the example's).
  const specFile = `${CRUCIBLE_SUITES}/counter.json`
  const specPath = join(root, specFile)
  say(specFile, writeNew(specPath, `${JSON.stringify(exampleSpec(fuzzFile), null, 2)}\n`))

  // The fuzz file: the spec's implementation, to change into the project's own.
  const fuzzPath = join(root, fuzzFile)
  say(fuzzFile, writeNew(fuzzPath, exampleFuzzFile(fuzzFile, typescript && fuzzFile.endsWith('.ts'))))

  // The rounds of exploration hold builds and scripts: never committed.
  const ignore = join(root, '.gitignore')
  const line = `${CRUCIBLE_ROUNDS}/`
  const text = textOf(ignore) ?? ''
  const lines = text.split('\n').map((l) => l.trim())
  if (lines.includes(line) || lines.includes(CRUCIBLE_ROUNDS)) {
    io.out(`Kept   .gitignore (it ignores ${line})`)
  } else {
    appendFileSync(ignore, `${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`)
    io.out(`Wrote  .gitignore (${line})`)
  }

  // What is left for the user, said once, never done here: no network.
  const missing = missingPackages(root)
  io.out('')
  if (missing.length) io.out(`Install what the fuzz file needs: npm install --save-dev ${missing.join(' ')}`)
  io.out(`Run it: radical fuzz. Then change ${specFile} into your system's worlds, actions and rules, and ${fuzzFile} into their implementation.`)
  if (found) {
    io.out('')
    io.out('Explore settings found from:')
    for (const line of found.found) io.out(`  ${line}`)
    if (found.missing.length) {
      io.out(`Not found: fill in by hand in ${CRUCIBLE_FILE}:`)
      for (const line of found.missing) io.out(`  ${line}`)
    }
    if (found.notes.length) {
      io.out('To check:')
      for (const line of found.notes) io.out(`  ${line}`)
    }
  } else {
    io.out(`For exploration rounds: radical crucible init --explore.`)
  }
  return 0
}

/** The packages a fuzz file needs that the repository's package.json does not list. */
function missingPackages(root: string): string[] {
  let listed: Record<string, string> = {}
  try {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Record<string, Record<string, string> | undefined>
    listed = { ...pkg.dependencies, ...pkg.devDependencies }
  } catch {
    // No package.json: every one is missing.
  }
  return ['@radicaltools/crucible', 'vitest', '@radicaltools/cli'].filter((name) => !(name in listed))
}

/** The spec of the example suite: a counter that never goes past its limit.
 *  Each part says what it becomes in the project's own spec. */
export function exampleSpec(file: string): SuiteSpec {
  return {
    suite: 'counter',
    implementation: file,
    description: 'An example: a counter that never goes past 100. Change it into your system: what it runs on, what can be done to it, and the rules that must hold after every step.',
    worlds: [{ name: 'empty', seed: 1, runs: 100, length: 20, description: 'A counter at 0.' }],
    actions: [
      { name: 'add', weight: 3, description: 'Adds to the counter, up to its limit.', parameters: { by: '1 to 30' } },
      { name: 'reset', weight: 1, description: 'Sets the counter back to 0.' },
    ],
    rules: [{ name: 'withinLimit', description: 'The counter is never past 100.' }],
  }
}

/** The implementation of the example spec: a fuzz file that passes as it is.
 *  Each part says what it becomes in the project's own file. */
export function exampleFuzzFile(file: string, typescript: boolean, specPath = `${CRUCIBLE_SUITES}/counter.json`): string {
  const types = typescript
  let spec = relative(dirname(file), specPath).split('\\').join('/')
  if (!spec.startsWith('.')) spec = `./${spec}`
  return `// A fuzz file of Radical Crucible: the implementation of the suite spec
// ${specPath}. The spec says what the suite runs on (its worlds,
// with the seeds and runs of CI), what can be done (its actions, with their
// weights) and what must hold after every step (its rules); this file gives
// each action's arguments, how a run starts and steps, and each rule's check,
// by the spec's names. radical fuzz runs it; a broken rule shrinks to the
// shortest sequence that breaks it, and radical fuzz --survey records it as a
// finding in .radical/crucible/findings. Each hardened or fixed finding of
// this file replays as its own test.
import { fc${types ? ', type SuiteImplementation' : ''} } from '@radicaltools/crucible'
import { fuzzSpec } from '@radicaltools/crucible/vitest'
import spec from '${spec}'
${types ? `
type Action = { a: 'add'; by: number } | { a: 'reset' }
interface Run { value: number }
` : ''}
const LIMIT = 100

${types ? 'const implementation: SuiteImplementation<Action, null, Run> = {' : 'const implementation = {'}
  // Each action's arguments, by its name in the spec.
  actions: {
    add: fc.record({ by: fc.integer({ min: 1, max: 30 }) }),
    reset: fc.constant({}),
  },
  // The rules a step checks, by their names in the spec.
  rules: ['withinLimit'],
  // Once per world: what its runs share (a server, a fixture).
  prepare: () => null,
  // The start of one run.
  start: () => ({ value: 0 }),
  // One action, then the rules: ctx.fail ends the run with the broken rule.
  step(run, action, ctx) {
    ctx.actions.push(action)
    run.value = action.a === 'add' ? Math.min(LIMIT, run.value + action.by) : 0
    ctx.trace.push(\`\${action.a}: \${run.value}\`)
    if (run.value > LIMIT) ctx.fail({ rule: 'withinLimit', detail: \`\${run.value} is past \${LIMIT}\`, differences: [] })
  },
}

fuzzSpec(spec, implementation)
`
}

// ─── status ──────────────────────────────────────────────────────────────────

export interface CrucibleStatus {
  /** The settings file, from the repository's root; null when there is none. */
  settings: string | null
  root: string
  fuzz: { file: string; exists: boolean }[]
  /** The suite specs of .radical/crucible/suites, each with what it holds,
   *  whether its implementation exists, and what is wrong with it. */
  suites: { spec: string; suite?: string; implementation?: string; exists: boolean; worlds: number; actions: number; rules: number; problems: string[] }[]
  /** Whether the settings say how to build and serve for an exploration round. */
  explore: boolean
  findings: Record<FindingStatus, number>
  open: { id: string; title: string; source: string }[]
  /** The last round of exploration, when there was one. */
  lastRound: { round: string; from: number; to: number; commit?: string; created?: string } | null
}

/** Where Crucible stands in the repository of `cwd`. */
export async function crucibleStatus(cwd: string): Promise<CrucibleStatus> {
  const config = await crucibleConfig(undefined, cwd)
  const empty = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<FindingStatus, number>
  if (!existsSync(config.file)) return { settings: null, root: config.root, fuzz: [], suites: await suitesOf(config.root), explore: false, findings: empty, open: [], lastRound: null }
  let raw: { findings?: unknown; fuzz?: unknown; explore?: { rounds?: unknown } | null } = {}
  try { raw = JSON.parse(readFileSync(config.file, 'utf8')) } catch { raw = {} }
  const fuzz = (Array.isArray(raw.fuzz) ? raw.fuzz : [])
    .filter((e): e is { file: string } => !!e && typeof (e as { file?: unknown }).file === 'string')
    .map((e) => ({ file: e.file, exists: existsSync(join(config.root, e.file)) }))
  const all: Finding[] = readFindings(join(config.root, typeof raw.findings === 'string' ? raw.findings : config.findings))
  const findings = { ...empty }
  for (const f of all) findings[f.status] = (findings[f.status] ?? 0) + 1
  const open = all.filter((f) => f.status === 'open' || f.status === 'question').map((f) => ({ id: f.id, title: f.title, source: f.source }))
  const roundsDir = join(config.root, typeof raw.explore?.rounds === 'string' ? raw.explore.rounds : CRUCIBLE_ROUNDS)
  let lastRound: CrucibleStatus['lastRound'] = null
  if (existsSync(roundsDir)) {
    for (const name of readdirSync(roundsDir)) {
      const m = /^round-(\d+)-(\d+)$/.exec(name)
      if (!m || (lastRound && Number(m[2]) <= lastRound.to)) continue
      let journal: { commit?: string; created?: string } = {}
      try { journal = JSON.parse(readFileSync(join(roundsDir, name, 'round.json'), 'utf8')) } catch { journal = {} }
      lastRound = { round: name, from: Number(m[1]), to: Number(m[2]), ...(journal.commit ? { commit: journal.commit } : {}), ...(journal.created ? { created: journal.created } : {}) }
    }
  }
  const explore = !!raw.explore && typeof raw.explore === 'object'
  return { settings: relative(config.root, config.file), root: config.root, fuzz, suites: await suitesOf(config.root), explore, findings, open, lastRound }
}

/** Each suite spec of the repository, as status shows it. */
async function suitesOf(root: string): Promise<CrucibleStatus['suites']> {
  return (await readSuiteSpecFiles(root)).map((file) => {
    const { spec, problems } = parseSuiteSpec(file.text, file.path)
    return spec
      ? { spec: file.path, suite: spec.suite, implementation: spec.implementation, exists: existsSync(join(root, spec.implementation)), worlds: spec.worlds.length, actions: spec.actions.length, rules: spec.rules.length, problems }
      : { spec: file.path, exists: false, worlds: 0, actions: 0, rules: 0, problems }
  })
}

async function status(args: string[], io: Io): Promise<number> {
  let values: { json?: boolean }
  try {
    ({ values } = parseArgs({ args, options: { json: { type: 'boolean' } }, strict: true }))
  } catch (error) {
    io.err(`${(error as Error).message}\n\n${CRUCIBLE_USAGE}`)
    return 2
  }
  const s = await crucibleStatus(io.cwd)
  if (values.json) {
    io.out(JSON.stringify(s, null, 2))
    return s.settings ? 0 : 2
  }
  if (!s.settings) {
    io.out(`No Crucible settings in ${s.root}: set it up with radical crucible init.`)
    return 2
  }
  io.out(`Settings: ${s.settings}`)
  io.out(`Fuzz files (${s.fuzz.length}):`)
  for (const f of s.fuzz) io.out(`  ${f.file}${f.exists ? '' : '  ✖ missing'}`)
  io.out(`Suites (${s.suites.length}):`)
  for (const t of s.suites) {
    if (t.problems.length) { io.out(`  ${t.spec}  ✖ ${t.problems.join(' ')}`); continue }
    io.out(`  ${t.suite}: ${t.worlds} world${t.worlds === 1 ? '' : 's'}, ${t.actions} action${t.actions === 1 ? '' : 's'}, ${t.rules} rule${t.rules === 1 ? '' : 's'} (${t.spec}) → ${t.implementation}${t.exists ? '' : '  ✖ missing'}`)
  }
  io.out(s.explore ? 'Explore settings: yes' : 'Explore settings: none (radical crucible init --explore)')
  io.out(`Findings: ${STATUSES.map((st) => `${s.findings[st]} ${st}`).join(', ')}`)
  for (const f of s.open) io.out(`  ${f.id}  ${f.title} (${f.source})`)
  io.out(s.lastRound
    ? `Last round: ${s.lastRound.round}${s.lastRound.commit ? ` at ${s.lastRound.commit}` : ''}${s.lastRound.created ? `, ${s.lastRound.created.slice(0, 10)}` : ''}`
    : 'Last round: none')
  return 0
}

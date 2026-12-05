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
import type { Io } from './check'
import { crucibleConfig } from './modelFolder'
import { findExploreSettings } from './crucibleExplore'

export const CRUCIBLE_USAGE = `Usage: radical crucible init [--file <path>] [--explore]
       radical crucible status [--json]

Radical Crucible in this repository.

  init                sets it up: writes ${CRUCIBLE_FILE} (the findings
                      folder and one fuzz file), the fuzz file itself (an
                      example world, action and rule that pass; a TypeScript
                      file where the repository has a tsconfig.json), and the
                      rounds folder in .gitignore. A file that exists is kept
                      as it is.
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
  status              the settings, each fuzz file and whether it exists, the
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
  if (existsSync(settings)) {
    let raw: Record<string, unknown> | undefined
    try { raw = JSON.parse(readFileSync(settings, 'utf8')) as Record<string, unknown> } catch { raw = undefined }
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

  // The fuzz file: an example that passes, to change into the project's own.
  const fuzzPath = join(root, fuzzFile)
  if (existsSync(fuzzPath)) {
    say(fuzzFile, false)
  } else {
    mkdirSync(dirname(fuzzPath), { recursive: true })
    writeFileSync(fuzzPath, exampleFuzzFile(fuzzFile, typescript && fuzzFile.endsWith('.ts')))
    say(fuzzFile, true)
  }

  // The rounds of exploration hold builds and scripts: never committed.
  const ignore = join(root, '.gitignore')
  const line = `${CRUCIBLE_ROUNDS}/`
  const lines = existsSync(ignore) ? readFileSync(ignore, 'utf8').split('\n').map((l) => l.trim()) : []
  if (lines.includes(line) || lines.includes(CRUCIBLE_ROUNDS)) {
    io.out(`Kept   .gitignore (it ignores ${line})`)
  } else {
    const text = existsSync(ignore) ? readFileSync(ignore, 'utf8') : ''
    appendFileSync(ignore, `${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`)
    io.out(`Wrote  .gitignore (${line})`)
  }

  // What is left for the user, said once, never done here: no network.
  const missing = missingPackages(root)
  io.out('')
  if (missing.length) io.out(`Install what the fuzz file needs: npm install --save-dev ${missing.join(' ')}`)
  io.out(`Run it: radical fuzz. Then change ${fuzzFile} into your system's actions and rules.`)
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

/** A fuzz file that passes as it is: a counter that never goes past its
 *  limit. Each part says what it becomes in the project's own file. */
export function exampleFuzzFile(file: string, typescript: boolean): string {
  const types = typescript
  return `// A fuzz file of Radical Crucible: random sequences of actions, with the
// system's rules checked after every step. radical fuzz runs it; a broken
// rule shrinks to the shortest sequence that breaks it, and
// radical fuzz --survey records it as a finding in .radical/crucible/findings.
//
// Change the counter below into your system: the actions a user or a client
// can take, what a run starts from, and the rules that must hold after each
// step. Each hardened or fixed finding of this file replays as its own test.
import { fc${types ? ', type FuzzSuite' : ''} } from '@radicaltools/crucible'
import { fuzzSuite } from '@radicaltools/crucible/vitest'
${types ? `
type Action = { a: 'add'; by: number } | { a: 'reset' }
interface Run { value: number }
` : ''}
const LIMIT = 100

${types ? 'const suite: FuzzSuite<Action, null, Run> = {' : 'const suite = {'}
  name: 'counter',
  // This file, from the repository's top, as findings name it.
  file: '${file}',
  // Every rule a step checks: each becomes a test case of each world.
  rules: ['withinLimit'],
  // What can be done, drawn at random.
  actions: fc.oneof(
    fc.record({ a: fc.constant('add'${types ? ' as const' : ''}), by: fc.integer({ min: 1, max: 30 }) }),
    fc.constant({ a: 'reset'${types ? ' as const' : ''} }),
  ),
  // The states a run starts from, with the seed, runs and longest sequence
  // of the fixed plan (radical fuzz night draws a seed and runs more).
  worlds: { empty: { seed: 1, runs: 100, maxLength: 20 } },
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

fuzzSuite(suite, { title: 'counter' })
`
}

// ─── status ──────────────────────────────────────────────────────────────────

export interface CrucibleStatus {
  /** The settings file, from the repository's root; null when there is none. */
  settings: string | null
  root: string
  fuzz: { file: string; exists: boolean }[]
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
  if (!existsSync(config.file)) return { settings: null, root: config.root, fuzz: [], explore: false, findings: empty, open: [], lastRound: null }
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
  return { settings: relative(config.root, config.file), root: config.root, fuzz, explore, findings, open, lastRound }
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
  io.out(s.explore ? 'Explore settings: yes' : 'Explore settings: none (radical crucible init --explore)')
  io.out(`Findings: ${STATUSES.map((st) => `${s.findings[st]} ${st}`).join(', ')}`)
  for (const f of s.open) io.out(`  ${f.id}  ${f.title} (${f.source})`)
  io.out(s.lastRound
    ? `Last round: ${s.lastRound.round}${s.lastRound.commit ? ` at ${s.lastRound.commit}` : ''}${s.lastRound.created ? `, ${s.lastRound.created.slice(0, 10)}` : ''}`
    : 'Last round: none')
  return 0
}

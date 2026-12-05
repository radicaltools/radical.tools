// ─── Radical Crucible over MCP ───────────────────────────────────────────────
// ADR Crucible over MCP runs the CLI. Each crucible_* tool runs one command of
// the radical CLI in the model's repository and returns what it printed and
// its exit status, unchanged: the same step a person runs in a terminal and
// CI runs in a job. crucible_start adds the fixed steps of a cycle to
// `radical crucible status`. Only two steps need an agent: exploring the
// product in a round, and writing a fix; a command checks each of them after.

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { buildInfo } from '@radical/common/version'
import { repositoryRoot } from '@radical/node-files/repositoryLayout'
import type { ToolDef } from '@radical/common/ai/tools'

/** The steps of a cycle, the same every time. */
export const CRUCIBLE_PROCEDURE = `Radical Crucible: a cycle, step by step. Every step but two is a command of the radical CLI that this server runs and whose result depends only on the repository; do the steps in this order and do not do their work yourself.

1. Set up (once): crucible_init. It writes .radical/crucible/crucible.json, a suite's spec (.radical/crucible/suites/counter.json: its worlds, actions and rules), the fuzz file that implements it and passes, and the rounds folder in .gitignore; with explore: true also how an exploration round builds and serves the product, found from the repository's files (run it again with explore: true on settings that have none). Correct by hand only what it says it could not find. Then install what it names. Change the spec first: its worlds (what a run starts from, with CI's seed and runs), the actions a user or a client can take (with their weights), and the rules the requirements and scenarios of the model say must hold after every step (search_model for them), each rule with "verifies": the id of the scenario it checks. Then change the fuzz file into the spec's implementation: each action's arguments and each rule's check by the spec's names; a run fails when the two name different actions or rules. Run crucible_fuzz until every world passes.
2. Fuzz: crucible_fuzz (plan "ci": the fixed seeds). With survey: true it goes on after each failure and records each new one as a finding (F-NNNN in .radical/crucible/findings). Plan "night" draws a seed and runs more.
3. Explore (an agent step, optional): needs explore settings (crucible_start says whether there are; else crucible_init with explore: true). crucible_explore_prepare with the number of runs. It builds once and writes a prompt per run. Start one agent per run with its PROMPT.md as its whole task, at the same time; each hands back a report ending in a JSON block. Then crucible_explore_verify re-runs every script a run hands back, and crucible_explore_record writes the findings of a report. Nothing an agent found counts before verify reproduced it.
4. Read the findings: crucible_finding with an id. Ask the user which to fix; a finding that is the intended behaviour is theirs to mark.
5. Fix (an agent step): change the code, nothing else. A fix changes no test, no finding and no settings.
6. Harden and gate: crucible_harden with the finding. A fuzz finding becomes the test that replays its steps; then crucible_harden with gate: true and the finding (or the test) checks the fix: the test must fail without it, pass with it, and pass several runs at once. A fix that does not pass the gate is not done: go back to 5.
7. Bind: crucible_harden with scenario (or set_verification) binds the test to the scenario it proves, in .radical/radical.json.
8. Check: get_issues, and radical check in CI, read the bound tests' results.

crucible_start tells where the repository stands at any time; call it again after each step you are unsure of.`

const RUN_TIMEOUT = 6 * 3_600_000
const KEEP = 24_000

export const CRUCIBLE_TOOL_DEFS: ToolDef[] = [
  {
    name: 'crucible_start',
    description: 'Start or go on with Radical Crucible in the model\'s repository: where it stands (its settings, fuzz files, findings by status with the open ones, the last exploration round; radical crucible status) and the fixed steps of a cycle, the two that need an agent marked. Call it first.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'crucible_init',
    description: 'Set Radical Crucible up in the model\'s repository (radical crucible init): its settings, a fuzz file that passes, and the rounds folder in .gitignore. A file that exists is kept as it is. With explore, also the settings of an exploration round and the runners of radical harden, found from the repository\'s files and added to settings that have none; it says what it could not find.',
    inputSchema: {
      type: 'object',
      properties: {
        file: { type: 'string', description: 'The fuzz file to write, from the repository\'s root. Default: tests/example.fuzz.test.ts, or .mjs without a tsconfig.json.' },
        explore: { type: 'boolean', description: 'Also write the explore settings and runners (radical crucible init --explore).' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'crucible_fuzz',
    description: 'Run the fuzz files of the repository\'s Crucible settings (radical fuzz): random sequences of actions with the rules checked after every step. Returns what it printed and its exit status (1: a rule broke). With survey, it goes on after each failure and records each new one as a finding.',
    inputSchema: {
      type: 'object',
      properties: {
        plan: { type: 'string', enum: ['ci', 'night'], description: 'ci (default): the seeds and runs each file fixes; night: a random seed and more runs.' },
        survey: { type: 'boolean', description: 'Go on after each failure and record each new one as a finding.' },
        world: { type: 'string', description: 'Run this world of each file only.' },
        seed: { type: 'number' },
        runs: { type: 'number' },
        replay: { type: 'string', description: 'Run a finding\'s steps again (F-0003) instead.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'crucible_finding',
    description: 'A finding of the repository\'s Crucible as its file has it: its rule, status, steps and what differs. Without an id, the findings by status with the open ones (radical crucible status).',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'F-0001, F-0002, …' } },
      additionalProperties: false,
    },
  },
  {
    name: 'crucible_harden',
    description: 'Turn a finding into a test, or gate a fix (radical harden). With a finding: a fuzz finding is marked hardened and its fuzz file replays its steps as a test. With gate: true and a finding or a test ("<file> › <name>"): the test must fail with the changed source files set back to the base, pass with them, and pass several runs at once; the working tree is left as it was. With scenario: the test is bound to it in .radical/radical.json.',
    inputSchema: {
      type: 'object',
      properties: {
        finding: { type: 'string', description: 'F-0003.' },
        gate: { type: 'boolean' },
        test: { type: 'string', description: 'For the gate: "<file> › <describe> › <name>".' },
        scenario: { type: 'string', description: 'The scenario the test proves, by name or id.' },
        base: { type: 'string', description: 'For the gate: the commit without the fix (default: the merge base with origin/main, else main).' },
        runs: { type: 'number', description: 'For the gate: runs at once (default 5).' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'crucible_explore_prepare',
    description: 'Prepare a round of exploratory runs (radical explore prepare): builds the project once, gives each run its folder, copy, ports and PROMPT.md, and writes the round\'s brief. Start one agent per run with its PROMPT.md as its whole task.',
    inputSchema: {
      type: 'object',
      properties: {
        runs: { type: 'number', description: 'How many runs.' },
        areas: { type: 'array', items: { type: 'string' }, description: 'An area per run, in order; a run without one picks its own.' },
        noBuild: { type: 'boolean', description: 'Copy what is built already.' },
      },
      required: ['runs'],
      additionalProperties: false,
    },
  },
  {
    name: 'crucible_explore_verify',
    description: 'Re-run the scripts a run of a round handed back, each on a fresh start of its build (radical explore verify): what each shows, as it shows it. Only what this reproduces is a finding.',
    inputSchema: {
      type: 'object',
      properties: {
        run: { type: 'number' },
        scripts: { type: 'array', items: { type: 'string' }, description: 'Each "<script> [args]", from the run\'s folder.' },
      },
      required: ['run', 'scripts'],
      additionalProperties: false,
    },
  },
  {
    name: 'crucible_explore_record',
    description: 'Write the findings of a run\'s report (the file holding its final message, which ends in a JSON block) as findings, with a copy of each one\'s script (radical explore record).',
    inputSchema: {
      type: 'object',
      properties: { report: { type: 'string', description: 'The report\'s file, absolute or from the repository\'s root.' } },
      required: ['report'],
      additionalProperties: false,
    },
  },
]

export const CRUCIBLE_TOOLS = new Set(CRUCIBLE_TOOL_DEFS.map((tool) => tool.name))
/** Tools that change no file. */
export const CRUCIBLE_READ_ONLY = new Set(['crucible_start', 'crucible_finding'])

/** The arguments of the radical command a tool call runs. */
export function crucibleArgs(name: string, input: Record<string, unknown>): string[] | string {
  const str = (key: string): string | undefined => (typeof input[key] === 'string' && (input[key] as string).trim() ? (input[key] as string).trim() : undefined)
  const num = (key: string): string | undefined => (typeof input[key] === 'number' && Number.isFinite(input[key]) ? String(input[key]) : undefined)
  const opt = (flag: string, value: string | undefined): string[] => (value === undefined ? [] : [flag, value])
  switch (name) {
    case 'crucible_start': return ['crucible', 'status', '--json']
    case 'crucible_init': return ['crucible', 'init', ...opt('--file', str('file')), ...(input.explore === true ? ['--explore'] : [])]
    case 'crucible_fuzz': {
      const replay = str('replay')
      if (replay) return ['fuzz', '--replay', replay]
      return ['fuzz', ...(str('plan') === 'night' ? ['night'] : []), ...(input.survey === true ? ['--survey'] : []), ...opt('--world', str('world')), ...opt('--seed', num('seed')), ...opt('--runs', num('runs'))]
    }
    case 'crucible_finding': return ['crucible', 'status']
    case 'crucible_harden': {
      const finding = str('finding')
      const test = str('test')
      if (input.gate === true) {
        if (!finding && !test) return 'crucible_harden: the gate needs a finding or a test.'
        return ['harden', '--gate', ...(finding ? [finding] : ['--test', test!]), ...opt('--base', str('base')), ...opt('--runs', num('runs'))]
      }
      if (!finding) return 'crucible_harden: give a finding, or gate: true with a finding or a test.'
      return ['harden', finding, ...opt('--scenario', str('scenario'))]
    }
    case 'crucible_explore_prepare': {
      const runs = num('runs')
      if (!runs) return 'crucible_explore_prepare: give the number of runs.'
      const areas = Array.isArray(input.areas) ? input.areas.filter((a): a is string => typeof a === 'string' && !!a.trim()) : []
      return ['explore', 'prepare', '--runs', runs, ...(areas.length ? ['--areas', areas.join(';')] : []), ...(input.noBuild === true ? ['--no-build'] : [])]
    }
    case 'crucible_explore_verify': {
      const run = num('run')
      const scripts = Array.isArray(input.scripts) ? input.scripts.filter((s): s is string => typeof s === 'string' && !!s.trim()) : []
      if (!run || !scripts.length) return 'crucible_explore_verify: give the run and at least one script.'
      return ['explore', 'verify', run, ...scripts]
    }
    case 'crucible_explore_record': {
      const report = str('report')
      if (!report) return 'crucible_explore_record: give the report\'s file.'
      return ['explore', 'record', report]
    }
    default: return `Unknown tool ${name}`
  }
}

/** The radical command of the repository: its own, else the CLI of this
 *  server's version through npx (the latest for a build of the sources). */
export function radicalCommand(root: string): { command: string; prefix: string[] } {
  for (let dir = root; ; dir = dirname(dir)) {
    const bin = join(dir, 'node_modules', '.bin', process.platform === 'win32' ? 'radical.cmd' : 'radical')
    if (existsSync(bin)) return { command: bin, prefix: [] }
    if (dirname(dir) === dir) break
  }
  const version = buildInfo().version
  return { command: process.platform === 'win32' ? 'npx.cmd' : 'npx', prefix: ['-y', `@radicaltools/cli@${/^\d+\.\d+\.\d+/.test(version) && !version.includes('dev') ? version.replace(/\+.*$/, '') : 'latest'}`] }
}

/** The repositories a Crucible command runs in now: one at a time each. */
const busy = new Set<string>()

/** Runs one tool call: the radical command it names, in the repository of
 *  the model folder. */
export async function crucibleCall(folder: string, name: string, input: unknown, signal?: AbortSignal): Promise<{ ok: boolean; text: string }> {
  const args = crucibleArgs(name, (input ?? {}) as Record<string, unknown>)
  if (typeof args === 'string') return { ok: false, text: args }
  const root = await repositoryRoot(folder) ?? resolve(folder, '..')
  if (name === 'crucible_finding' && typeof (input as { id?: unknown } | undefined)?.id === 'string') return finding(root, (input as { id: string }).id)
  if (busy.has(root)) return { ok: false, text: 'Another Crucible command runs in this repository now: wait for its answer, then call again.' }
  busy.add(root)
  try {
    const { command, prefix } = radicalCommand(root)
    const { code, output } = await runCommand(command, [...prefix, ...args], root, signal)
    const line = `$ radical ${args.join(' ')}\n(exit ${code})\n`
    if (name === 'crucible_start') return start(output, code)
    return { ok: code === 0 || (name === 'crucible_fuzz' && code === 1), text: `${line}${output}` }
  } finally {
    busy.delete(root)
  }
}

/** crucible_start: the status, read, and the steps of a cycle. */
function start(output: string, code: number): { ok: boolean; text: string } {
  let status: { settings: string | null; fuzz: { file: string; exists: boolean }[]; suites?: { spec: string; suite?: string; implementation?: string; exists: boolean; worlds: number; actions: number; rules: number; problems: string[] }[]; explore?: boolean; findings: Record<string, number>; open: { id: string; title: string; source: string }[]; lastRound: { round: string; commit?: string } | null }
  try {
    status = JSON.parse(output.slice(output.indexOf('{')))
  } catch {
    return { ok: false, text: `radical crucible status --json failed (exit ${code}):\n${output}` }
  }
  const lines: string[] = []
  if (!status.settings) {
    lines.push('Crucible is not set up in this repository: call crucible_init (step 1).')
  } else {
    lines.push(`Settings: ${status.settings}`)
    lines.push(`Fuzz files: ${status.fuzz.map((f) => `${f.file}${f.exists ? '' : ' (missing)'}`).join(', ') || 'none'}`)
    for (const t of status.suites ?? []) lines.push(t.problems.length ? `Suite spec ${t.spec}: ${t.problems.join(' ')}` : `Suite ${t.suite}: ${t.worlds} worlds, ${t.actions} actions, ${t.rules} rules (${t.spec}) → ${t.implementation}${t.exists ? '' : ' (missing)'}`)
    lines.push(status.explore ? 'Explore settings: yes' : 'Explore settings: none (crucible_init with explore: true, before step 3)')
    lines.push(`Findings: ${Object.entries(status.findings).map(([s, n]) => `${n} ${s}`).join(', ')}`)
    for (const f of status.open) lines.push(`  ${f.id}  ${f.title} (${f.source})`)
    lines.push(`Last exploration round: ${status.lastRound ? `${status.lastRound.round}${status.lastRound.commit ? ` at ${status.lastRound.commit}` : ''}` : 'none'}`)
  }
  return { ok: true, text: `${lines.join('\n')}\n\n${CRUCIBLE_PROCEDURE}` }
}

/** A finding's file, as it is. */
async function finding(root: string, id: string): Promise<{ ok: boolean; text: string }> {
  if (!/^F-\d+$/.test(id)) return { ok: false, text: `crucible_finding: ${id} is no finding id (F-0001).` }
  const { readFile } = await import('node:fs/promises')
  for (const folder of ['.radical/crucible/findings', 'crucible/findings']) {
    const file = join(root, folder, `${id}.md`)
    if (existsSync(file)) return { ok: true, text: await readFile(file, 'utf8') }
  }
  return { ok: false, text: `No finding ${id} in .radical/crucible/findings.` }
}

function runCommand(command: string, args: string[], cwd: string, signal?: AbortSignal): Promise<{ code: number; output: string }> {
  return new Promise((done) => {
    let output = ''
    const child = spawn(command, args, { cwd, env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' }, shell: process.platform === 'win32' })
    const keep = (d: Buffer) => { output = (output + d.toString()).slice(-KEEP * 4) }
    child.stdout.on('data', keep)
    child.stderr.on('data', keep)
    const timer = setTimeout(() => child.kill('SIGTERM'), RUN_TIMEOUT)
    const stop = () => child.kill('SIGTERM')
    signal?.addEventListener('abort', stop, { once: true })
    child.on('error', (error) => { output += `\n${command}: ${error.message}`; })
    child.on('close', (code) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
      // eslint-disable-next-line no-control-regex
      const plain = output.replace(/\x1b\[[0-9;]*m/g, '')
      done({ code: code ?? 2, output: plain.length > KEEP ? `… (the first ${plain.length - KEEP} characters left out)\n${plain.slice(-KEEP)}` : plain })
    })
  })
}

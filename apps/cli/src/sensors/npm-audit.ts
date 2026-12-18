// The known vulnerabilities of a project's npm dependencies, as npm audit
// reports them: each advisory once, apart for production and development
// dependencies. It judges nothing: a condition states the limit
// (`npm.vulnerabilities.severity{scope=production,severity=high} == 0`). One
// accepted in a file, with a reason and a date, is counted apart until then.

import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { commandWords } from '@radical/common/check'
import type { SensorAdapter, SensorValue } from './types'

const NPM = 'npm'
type Scope = 'production' | 'development'
const SEVERITIES = ['critical', 'high', 'moderate', 'low', 'info'] as const

interface Advisory { package: string; id: string; severity: string; title: string }
interface Audit { advisories: Map<string, Advisory>; production: number; development: number }
interface Acceptance { package: string; advisories?: string[]; reason: string; until: string }

/** npm's answer to `npm audit --json`; it exits 1 when it found any, so the
 *  answer alone says whether it could look. */
function npmAudit(command: string, base: string[], args: string[], cwd: string): Promise<string> {
  return new Promise((done, fail) => {
    const child = spawn(command, [...base, 'audit', '--json', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8').on('data', (d: string) => { stdout += d })
    child.stderr.setEncoding('utf8').on('data', (d: string) => { stderr += d })
    child.on('error', (error) => fail(new Error(`cannot run ${command}: ${error.message}`)))
    child.on('close', () => (stdout.trim() ? done(stdout) : fail(new Error(`npm audit said nothing${stderr.trim() ? `: ${stderr.trim()}` : ''}`))))
  })
}

interface Answer {
  error?: { summary?: unknown; code?: unknown }
  message?: unknown
  vulnerabilities?: Record<string, { via?: unknown[] }>
  metadata?: { dependencies?: { prod?: unknown; dev?: unknown } }
}

/** What npm says went wrong, or what it needs when it says nothing. */
function whyNot(data: Answer | null): string {
  const why = [data?.error?.summary, data?.message, data?.error?.code].find((w) => typeof w === 'string' && w.trim())
  return why ? `: ${String(why).trim()}` : ' (it needs npm 7 or later and a package-lock.json)'
}

function advisoryOf({ name, url, source, severity, title }: Record<string, unknown>): Advisory {
  return {
    package: String(name),
    id: typeof url === 'string' && url ? url.slice(url.lastIndexOf('/') + 1) : String(source),
    severity: (SEVERITIES as readonly unknown[]).includes(severity) ? String(severity) : 'info',
    title: String(title ?? ''),
  }
}

/** The advisories of an answer: npm names a package for every one it depends
 *  on that is vulnerable, and only the advisories themselves are objects. */
export function readAudit(text: string): Audit {
  let data: Answer | null
  try { data = JSON.parse(text) } catch { throw new Error('npm audit answered no JSON') }
  const { prod, dev } = data?.metadata?.dependencies ?? {}
  if (!data?.vulnerabilities || typeof prod !== 'number' || typeof dev !== 'number') throw new Error(`npm audit could not look${whyNot(data)}`)
  const advisories = new Map<string, Advisory>()
  for (const via of Object.values(data.vulnerabilities).flatMap((found) => found.via ?? [])) {
    if (via === null || typeof via !== 'object') continue
    const a = advisoryOf(via as Record<string, unknown>)
    advisories.set(`${a.package} ${a.id}`, a)
  }
  return { advisories, production: prod, development: dev }
}

const isDay = (text: unknown): text is string =>
  typeof text === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(text) && new Date(`${text}T00:00:00Z`).toJSON()?.slice(0, 10) === text

/** The acceptances of a file; throws on one without a package, a reason or a
 *  date: what nobody explained is not accepted. */
export function readAccepted(text: string, file: string): Acceptance[] {
  let data: unknown
  try { data = JSON.parse(text) } catch { throw new Error(`${file} is no JSON`) }
  const list = (data as { accepted?: unknown } | null)?.accepted
  if (!Array.isArray(list)) throw new Error(`${file} has no list "accepted"`)
  return list.map((entry: Partial<Acceptance> | null, i) => {
    const at = `${file}: entry ${i + 1}${typeof entry?.package === 'string' && entry.package ? ` (${entry.package})` : ''}`
    if (typeof entry?.package !== 'string' || !entry.package.trim()) throw new Error(`${at} names no package`)
    if (typeof entry.reason !== 'string' || !entry.reason.trim()) throw new Error(`${at} has no reason`)
    if (!isDay(entry.until)) throw new Error(`${at} has no date it ends on ("until": "YYYY-MM-DD")`)
    const ids = entry.advisories
    if (ids !== undefined && !(Array.isArray(ids) && ids.length && ids.every((id) => typeof id === 'string'))) throw new Error(`${at}: "advisories" is a list of their ids (GHSA-…); leave it out for every one of the package`)
    return { package: entry.package, reason: entry.reason, until: entry.until, ...(ids ? { advisories: ids } : {}) }
  })
}

/** The counts of one scope: those open, by severity and by package, and
 *  those accepted. */
function scopeValues(scope: Scope, found: Advisory[], isAccepted: (a: Advisory) => boolean, dependencies: number): SensorValue[] {
  const open = found.filter((a) => !isAccepted(a))
  const byPackage = new Map<string, number>()
  for (const a of open) byPackage.set(a.package, (byPackage.get(a.package) ?? 0) + 1)
  return [
    { metric: 'npm.vulnerabilities', value: open.length, labels: { scope } },
    ...SEVERITIES.map((severity) => ({ metric: 'npm.vulnerabilities.severity', value: open.filter((a) => a.severity === severity).length, labels: { scope, severity } })),
    ...[...byPackage].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, value]) => ({ metric: 'npm.vulnerabilities.package', value, labels: { scope, package: name } })),
    { metric: 'npm.vulnerabilities.accepted', value: found.length - open.length, labels: { scope } },
    { metric: 'npm.dependencies', value: dependencies, labels: { scope } },
  ]
}

/** npm, cut down, for the fixture: what npm 11 answers, with and without
 *  the development dependencies. */
const FIXTURE_NPM = `import { readFileSync } from 'node:fs'
const answer = process.argv.includes('--omit=dev') ? 'production.json' : 'all.json'
process.stdout.write(readFileSync(answer, 'utf8'))
process.exit(1)
`
const advisory = (name: string, id: string, severity: string, title: string) =>
  ({ source: 1100000, name, dependency: name, title, url: `https://github.com/advisories/${id}`, severity, cwe: ['CWE-400'], cvss: { score: 7.5, vectorString: null }, range: '<2.0.0' })
const vulnerable = (name: string, severity: string, via: unknown[], effects: string[] = []) =>
  ({ name, severity, isDirect: !effects.length, via, effects, range: '<2.0.0', nodes: [`node_modules/${name}`], fixAvailable: true })
const answer = (vulnerabilities: object) =>
  JSON.stringify({ auditReportVersion: 2, vulnerabilities, metadata: { dependencies: { prod: 268, dev: 877, optional: 224, peer: 11, peerOptional: 0, total: 1220 } } })
const PRODUCTION = {
  tar: vulnerable('tar', 'critical', [advisory('tar', 'GHSA-34x7-hfp2-rc4v', 'critical', 'Arbitrary file overwrite')], ['canvas']),
  canvas: vulnerable('canvas', 'critical', ['tar'], ['unpdf']),
  electron: vulnerable('electron', 'high', [advisory('electron', 'GHSA-532v-xpq5-8h95', 'high', 'Use after free')]),
}

export const npmAuditAdapter: SensorAdapter = {
  name: 'npm-audit',
  description: 'reads the known vulnerabilities of a project\'s npm dependencies with npm audit, production and development apart',
  usage: `radical sense npm-audit [--cwd <dir>] [--accepted <file>] [--npm <command>]

  Runs npm audit (npm 7 or later, over package-lock.json; it asks the npm
  registry) and counts each advisory once, however many packages pull it in:
    npm.vulnerabilities{scope=production|development}    open ones
    npm.vulnerabilities.severity{scope=…,severity=critical|high|moderate|low|info}
    npm.vulnerabilities.package{scope=…,package=<name>}  of packages with any
    npm.vulnerabilities.accepted{scope=…}                accepted, not open
    npm.vulnerabilities.accepted.unused                  acceptances that match
                                                         nothing npm reports
    npm.dependencies{scope=…}                            dependencies audited
  One found in both scopes counts as production. What a bundler takes from
  devDependencies into a package counts as development.

  --cwd <dir>        the project (default: the working directory)
  --accepted <file>  the vulnerabilities accepted, each with a reason and the
                     last day it holds, after which they are open again:
                     { "accepted": [{ "package": "electron", "until": "2030-01-31",
                       "reason": "…", "advisories": ["GHSA-…"] }] }
                     Without advisories it holds for all of the package's.
  --npm <command>    the command that runs npm (default: ${NPM})
  so a condition states the limit:
    npm.vulnerabilities.severity{scope=production,severity=high} == 0`,
  options: { cwd: { type: 'string' }, accepted: { type: 'string' }, npm: { type: 'string' } },
  async measure({ args, options, cwd }) {
    if (args.length) throw new Error(`npm-audit takes no input (${args.join(' ')}): name the project with --cwd`)
    const named = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value.trim() : undefined)
    const file = named(options.accepted)
    const accepted = file ? readAccepted(await readFile(resolve(cwd, file), 'utf8').catch((e: NodeJS.ErrnoException) => {
      throw new Error(`cannot read ${file}: ${e.code === 'ENOENT' ? 'no such file' : e.message}`)
    }), file) : []
    const [command, ...base] = commandWords(named(options.npm) ?? NPM)
    const project = resolve(cwd, named(options.cwd) ?? '.')
    const [all, shipped] = (await Promise.all([
      // NODE_ENV=production would leave the development dependencies out.
      npmAudit(command, base, ['--include=dev'], project),
      npmAudit(command, base, ['--omit=dev'], project),
    ])).map(readAudit)

    const today = new Date().toISOString().slice(0, 10)
    const covers = (entry: Acceptance, a: Advisory): boolean => entry.package === a.package && (!entry.advisories || entry.advisories.includes(a.id))
    const isAccepted = (a: Advisory): boolean => accepted.some((entry) => entry.until >= today && covers(entry, a))
    const production = [...shipped.advisories.values()]
    const development = [...all.advisories].filter(([key]) => !shipped.advisories.has(key)).map(([, a]) => a)
    for (const a of production.filter((x) => !isAccepted(x))) process.stderr.write(`open in production: ${a.severity} ${a.package} ${a.id} ${a.title}\n`)
    return [
      ...scopeValues('production', production, isAccepted, all.production),
      ...scopeValues('development', development, isAccepted, all.development),
      { metric: 'npm.vulnerabilities.accepted.unused', value: accepted.filter((entry) => ![...production, ...development].some((a) => covers(entry, a))).length },
    ]
  },
  fixture: {
    args: [],
    options: { npm: `"${process.execPath}" npm.mjs`, accepted: 'accepted.json' },
    files: {
      'npm.mjs': FIXTURE_NPM,
      'production.json': answer(PRODUCTION),
      'all.json': answer({ ...PRODUCTION, vite: vulnerable('vite', 'moderate', [advisory('vite', 'GHSA-4w7w-66w2-5vf9', 'moderate', 'Path traversal')]) }),
      'accepted.json': JSON.stringify({ accepted: [{ package: 'electron', until: '2999-12-31', reason: 'The update is a change of its own.' }] }),
    },
  },
}

// The findings of a static analyser from SARIF 2.1.0, the format CodeQL,
// ESLint (through a formatter), Semgrep and most others write. Values are
// counts per tool, over all the files named: a condition states the limit
// (`sarif.security{tool=CodeQL} == 0`). A suppressed finding is never among
// the open ones; it is counted apart, with those suppressed in the code
// without a reason.

import { readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { SensorAdapter, SensorValue } from './types'

interface Rule { id?: unknown; defaultConfiguration?: { level?: unknown }; properties?: { tags?: unknown; 'security-severity'?: unknown } }
interface Component { name?: unknown; rules?: Rule[] }
interface Suppression { kind?: unknown; status?: unknown; justification?: unknown }
interface Result {
  ruleId?: unknown
  ruleIndex?: unknown
  rule?: { id?: unknown; index?: unknown; toolComponent?: { index?: unknown } }
  kind?: unknown
  level?: unknown
  baselineState?: unknown
  suppressions?: Suppression[]
  properties?: { 'security-severity'?: unknown }
}
interface Run {
  tool?: { driver?: Component; extensions?: Component[] }
  invocations?: Array<{ executionSuccessful?: unknown; exitCodeDescription?: unknown }>
  results?: Result[] | null
}

export const SECURITY_SEVERITIES = ['critical', 'high', 'medium', 'low', 'unrated'] as const
type Severity = (typeof SECURITY_SEVERITIES)[number]

/** A finding is a result that fails its rule and is still there. */
const isFinding = (r: Result): boolean =>
  !['pass', 'notApplicable', 'informational'].includes(String(r.kind ?? 'fail')) && r.baselineState !== 'absent'

/** The suppressions that hold: one under review or rejected does not. */
const holding = (r: Result): Suppression[] =>
  (Array.isArray(r.suppressions) ? r.suppressions : []).filter((s) => s.status === undefined || s.status === 'accepted')

/** The rule a result names, by its index or its id. */
function ruleOf(run: Run, r: Result): Rule | undefined {
  const at = r.rule?.toolComponent?.index
  const component = typeof at === 'number' ? run.tool?.extensions?.[at] : run.tool?.driver
  const index = typeof r.rule?.index === 'number' ? r.rule.index : r.ruleIndex
  const named = typeof index === 'number' && index >= 0 ? component?.rules?.[index] : undefined
  if (named) return named
  const id = r.ruleId ?? r.rule?.id
  return [run.tool?.driver, ...(run.tool?.extensions ?? [])].flatMap((c) => c?.rules ?? []).find((rule) => rule.id === id)
}

/** The severity of a security finding by its CVSS-like score, as GitHub
 *  grades it; unrated when only a tag says it is one; null when it is none. */
function securityOf(run: Run, r: Result): Severity | null {
  const rule = ruleOf(run, r)
  const given = r.properties?.['security-severity'] ?? rule?.properties?.['security-severity']
  const score = given === undefined || given === null || given === '' ? NaN : Number(given)
  if (score >= 9) return 'critical'
  if (score >= 7) return 'high'
  if (score >= 4) return 'medium'
  if (score > 0) return 'low'
  const tags = rule?.properties?.tags
  return Array.isArray(tags) && tags.includes('security') ? 'unrated' : null
}

/** The runs of a SARIF file; throws when it has none or its tool failed. */
function runsOf(text: string, file: string): Run[] {
  let data: unknown
  try { data = JSON.parse(text) } catch { throw new Error(`${file} is no JSON`) }
  const runs = (data as { runs?: unknown } | null)?.runs
  if (!Array.isArray(runs)) throw new Error(`${file} is no SARIF file (no runs)`)
  if (!runs.length) throw new Error(`${file} holds no run: nothing was analysed`)
  for (const run of runs as Run[]) {
    const tool = run?.tool?.driver?.name
    if (typeof tool !== 'string' || !tool.trim()) throw new Error(`${file}: a run names no tool`)
    const failed = run.invocations?.find((i) => i?.executionSuccessful === false)
    if (failed) throw new Error(`${file}: ${tool} says its analysis failed${typeof failed.exitCodeDescription === 'string' ? ` (${failed.exitCodeDescription})` : ''}`)
    // SARIF: a run without results found no way to look for them.
    if (!Array.isArray(run.results)) throw new Error(`${file}: the run of ${tool} has no results: its analysis did not finish`)
  }
  return runs as Run[]
}

/** The files named, and every *.sarif (or *.sarif.json) of a directory. */
async function readRuns(inputs: string[], cwd: string): Promise<Run[]> {
  const out: Run[] = []
  for (const input of inputs) {
    const path = resolve(cwd, input)
    const entries = await readdir(path).catch((e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOTDIR') return null
      throw new Error(`cannot read ${input}: ${e.code === 'ENOENT' ? 'no such file or directory (run the analyser first)' : e.message}`)
    })
    if (!entries) { out.push(...runsOf(await readFile(path, 'utf8'), input)); continue }
    const names = entries.filter((f) => /\.sarif(\.json)?$/.test(f)).sort()
    if (!names.length) throw new Error(`no *.sarif file in ${input}`)
    for (const name of names) out.push(...runsOf(await readFile(join(path, name), 'utf8'), join(input, name)))
  }
  return out
}

const ruleIdOf = (run: Run, r: Result): string => String(r.ruleId ?? r.rule?.id ?? ruleOf(run, r)?.id ?? 'unnamed')

/** The counts that can be given a name of the caller's, over every tool. */
const COUNTS = new Map<string, (run: Run, r: Result) => boolean>(Object.entries({
  findings: () => true,
  // SARIF: a result without a level has its rule's, and a rule without one, warning.
  errors: (run: Run, r: Result) => (r.level ?? ruleOf(run, r)?.defaultConfiguration?.level ?? 'warning') === 'error',
  security: (run: Run, r: Result) => securityOf(run, r) !== null,
}))

/** `<metric>=<count>`: a rule of a Hub pack names one metric in every
 *  repository, whichever tool writes the file. */
function parseNamed(text: string): { metric: string; counts: (run: Run, r: Result) => boolean } {
  const m = /^([A-Za-z_][\w.:/-]*)=(.+)$/.exec(text)
  if (!m) throw new Error(`--metric ${text} is not <metric>=<count>`)
  const [, metric, count] = m
  if (count.startsWith('rule:')) {
    const ids = count.slice('rule:'.length).split(',').map((id) => id.trim()).filter(Boolean)
    if (!ids.length) throw new Error(`--metric ${text} names no rule`)
    return { metric, counts: (run, r) => ids.includes(ruleIdOf(run, r)) }
  }
  const counts = COUNTS.get(count)
  if (!counts) throw new Error(`--metric ${text}: "${count}" is no count; it is one of ${[...COUNTS.keys()].join(', ')} or rule:<id>[,<id>]`)
  return { metric, counts }
}

/** The open findings each name asks for, over all the runs. */
const namedValues = (runs: Run[], named: string[]): SensorValue[] =>
  named.map(parseNamed).map(({ metric, counts }) => ({
    metric,
    value: runs.reduce((n, run) => n + run.results!.filter((r) => isFinding(r) && !holding(r).length && counts(run, r)).length, 0),
  }))

/** The counts of each tool over its runs. */
function sarifValues(runs: Run[]): SensorValue[] {
  const tools = new Map<string, Run[]>()
  for (const run of runs) {
    const name = String(run.tool!.driver!.name).trim()
    tools.set(name, [...(tools.get(name) ?? []), run])
  }
  const values: SensorValue[] = []
  for (const [tool, of] of tools) {
    const bySeverity = Object.fromEntries(SECURITY_SEVERITIES.map((s) => [s, 0])) as Record<Severity, number>
    const byRule = new Map<string, number>()
    const suppressed = { all: 0, in_source: 0, external: 0, unjustified: 0 }
    let open = 0
    let security = 0
    const rules = new Set<string>()
    for (const run of of) {
      for (const c of [run.tool?.driver, ...(run.tool?.extensions ?? [])]) for (const r of c?.rules ?? []) if (typeof r.id === 'string') rules.add(r.id)
      for (const r of run.results!.filter(isFinding)) {
        const held = holding(r)
        if (held.length) {
          suppressed.all++
          const inSource = held.filter((s) => s.kind === 'inSource')
          if (inSource.length) suppressed.in_source++
          else suppressed.external++
          if (inSource.length && !inSource.some((s) => typeof s.justification === 'string' && s.justification.trim())) suppressed.unjustified++
          continue
        }
        open++
        const severity = securityOf(run, r)
        if (severity) { security++; bySeverity[severity]++ }
        const id = ruleIdOf(run, r)
        byRule.set(id, (byRule.get(id) ?? 0) + 1)
      }
    }
    const labels = { tool }
    values.push(
      { metric: 'sarif.findings', value: open, labels },
      { metric: 'sarif.security', value: security, labels },
      ...SECURITY_SEVERITIES.map((severity) => ({ metric: 'sarif.security.severity', value: bySeverity[severity], labels: { tool, severity } })),
      { metric: 'sarif.quality', value: open - security, labels },
      { metric: 'sarif.suppressed', value: suppressed.all, labels },
      { metric: 'sarif.suppressed.in_source', value: suppressed.in_source, labels },
      { metric: 'sarif.suppressed.external', value: suppressed.external, labels },
      { metric: 'sarif.suppressed.unjustified', value: suppressed.unjustified, labels },
      { metric: 'sarif.rules', value: rules.size, labels },
      ...[...byRule].sort(([a], [b]) => (a < b ? -1 : 1)).map(([rule, value]) => ({ metric: 'sarif.rule', value, labels: { tool, rule } })),
    )
  }
  return values
}

const at = (uri: string, startLine: number) => [{ physicalLocation: { artifactLocation: { uri, uriBaseId: '%SRCROOT%' }, region: { startLine } } }]

export const sarifAdapter: SensorAdapter = {
  name: 'sarif',
  description: 'reads SARIF files of static analysers (CodeQL, ESLint, Semgrep, …) as counts of open and suppressed findings per tool',
  usage: `radical sense sarif <file>|<dir>… [--metric <name>=<count>]…

  Reads SARIF 2.1.0 from the files named, or every *.sarif of the directories
  named, and counts over all of them, for each tool (the label tool, the name
  in its runs, e.g. CodeQL):
    sarif.findings             open findings
    sarif.security             the open ones whose rule is about security (it
                               has a security-severity, or the tag security)
    sarif.security.severity{severity=critical|high|medium|low|unrated}
                               those by the rule's security-severity, as GitHub
                               grades it (9.0, 7.0, 4.0 and above)
    sarif.quality              the other open ones
    sarif.rule{rule=<id>}      the open findings of one rule, of those with any
    sarif.suppressed           findings suppressed, never counted as open
    sarif.suppressed.in_source, .external    in the code; in a file or setting
    sarif.suppressed.unjustified             in the code, without a reason
    sarif.rules                rules the tool lists
  so a condition states the limit:
    sarif.security{tool=CodeQL} == 0
  --metric   one count over all the files also under a name of your own, as the
             rules of the Hub's packs name it: findings, errors (the open ones
             of level error), security, or rule:<id>[,<id>], e.g.
             --metric code.linter-errors=errors
             A rule the tool does not run counts 0: see that it is switched on
  A file without runs, or whose tool says its analysis failed, measures
  nothing: no findings in a broken analysis is no clean code.`,
  options: { metric: { type: 'string', multiple: true } },
  async measure({ args, options, cwd }) {
    if (!args.length) throw new Error('name the SARIF files, or a directory of them')
    const named = (options.metric as string[] | undefined) ?? []
    named.forEach(parseNamed)
    const runs = await readRuns(args, cwd)
    return [...sarifValues(runs), ...namedValues(runs, named)]
  },
  fixture: {
    // What CodeQL 2.27 and ESLint write, cut down: three security findings
    // (one accepted with a reason, one without), a quality finding, and lint
    // findings of which one is recorded in eslint-suppressions.json.
    args: ['reports/sarif'],
    files: {
      'reports/sarif/codeql-javascript.sarif': JSON.stringify({
        $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
        version: '2.1.0',
        runs: [{
          tool: {
            driver: {
              name: 'CodeQL', organization: 'GitHub', semanticVersion: '2.27.7',
              rules: [
                { id: 'js/command-line-injection', name: 'js/command-line-injection', defaultConfiguration: { enabled: true, level: 'error' }, properties: { tags: ['correctness', 'security', 'external/cwe/cwe-078'], kind: 'path-problem', precision: 'high', 'problem.severity': 'error', 'security-severity': '9.8' } },
                { id: 'js/polynomial-redos', name: 'js/polynomial-redos', defaultConfiguration: { enabled: true, level: 'warning' }, properties: { tags: ['security', 'external/cwe/cwe-1333'], kind: 'path-problem', precision: 'high', 'problem.severity': 'warning', 'security-severity': '7.5' } },
                { id: 'js/unused-local-variable', name: 'js/unused-local-variable', defaultConfiguration: { enabled: true, level: 'note' }, properties: { tags: ['maintainability'], kind: 'problem', precision: 'very-high', 'problem.severity': 'recommendation' } },
              ],
            },
            extensions: [{ name: 'codeql/javascript-queries', semanticVersion: '2.5.2' }],
          },
          invocations: [{ executionSuccessful: true }],
          results: [
            { ruleId: 'js/command-line-injection', ruleIndex: 0, message: { text: 'This command line depends on a user-provided value.' }, locations: at('src/server.js', 3), suppressions: [] },
            { ruleId: 'js/command-line-injection', ruleIndex: 0, message: { text: 'This command line depends on a user-provided value.' }, locations: at('src/server.js', 5), suppressions: [{ kind: 'inSource', justification: 'the test server runs on localhost only' }] },
            { ruleId: 'js/polynomial-redos', ruleIndex: 1, message: { text: 'This regular expression may run slow on strings with many repetitions of \' \'.' }, locations: at('src/read.js', 12), suppressions: [{ kind: 'inSource' }] },
            { ruleId: 'js/unused-local-variable', ruleIndex: 2, message: { text: 'Unused variable unused.' }, locations: at('src/server.js', 8), suppressions: [] },
          ],
          columnKind: 'utf16CodeUnits',
        }],
      }),
      'reports/sarif/eslint.sarif': JSON.stringify({
        version: '2.1.0',
        runs: [{
          tool: { driver: { name: 'ESLint', version: '10.17.0', rules: [{ id: 'complexity' }, { id: 'prefer-const' }] } },
          invocations: [{ executionSuccessful: true }],
          results: [
            { ruleId: 'complexity', level: 'error', message: { text: "Function 'read' has a complexity of 22. Maximum allowed is 15." }, locations: at('src/read.js', 4), suppressions: [{ kind: 'external' }] },
            { ruleId: 'prefer-const', level: 'error', message: { text: "'at' is never reassigned. Use 'const' instead." }, locations: at('src/read.js', 9) },
          ],
        }],
      }),
    },
  },
}

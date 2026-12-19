// The night's measurements, turned into findings (ADR Studio's speed is
// measured nightly). Each metric condition of an automated fitness function
// triggered on the night (--trigger nightly, as radical sense run --trigger
// nightly ran its measure) that does not hold, or that the night measured
// nothing for, becomes a finding in the findings
// folder (source sense), unless an open finding already says the same. The
// conditions are evaluated as radical check evaluates them; one against a
// baseline compares with the median of the earlier nights (--baseline), makes
// no finding while there are none, and makes one only when the night before
// was beyond its own baseline too: one slow night is no finding. A condition
// measured for each element the fitness function's ADR constrains (the
// element label radical sense run puts on a sensor's measurements) is judged
// for each element on its own measurements and earlier nights, as radical
// check judges it.
//
// The findings wait in one standing pull request (nightly.yml) until someone
// merges it. --proposed holds the finding files it has: what the night finds
// again keeps its number, its first day and what a person wrote into it, what
// holds again is left out, and what the night could not judge stays.
//
//   tsx tools/nightly-findings.ts <model folder> <findings folder>
//       --metrics <file|dir> [--metrics …] [--baseline <file|dir> …] --trigger <event>
//       [--proposed <dir>] [--commit <sha>] [--run <url>]
//       [--body <file>] [--comment <file>]
//
// Prints the findings written, one path a line; nothing when there are none.
// --body gets the pull request's text, --comment what came and what went
// since the night before (no file when nothing did).

import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { deserializeFromMdFolder } from '@radical/common/formats/mdFolder'
import { MdFolderSession } from '@radical/common/formats/mdFolderSync'
import { ELEMENT_LABEL, REVIEW_METRIC, evaluateMetric, parseConditions, parseMaxAge, parseMetricsFile, type Measurement } from '@radical/common/check'
import type { C4Node } from '@radical/common/c4'
import { diskFolderStorage } from '@radical/node-files/diskFolderStorage'
import { nextFindingId, readFindings, writeFinding, type Finding } from '@radical/crucible/findings'

export interface NightlyOptions {
  /** The event the night's fitness functions are triggered on (nightly). */
  trigger: string
  commit?: string
  /** The CI run, linked from the finding. */
  run?: string
  now: number
}

const OPEN = new Set(['open', 'question'])

type Condition = Parameters<typeof evaluateMetric>[0]
type Result = ReturnType<typeof evaluateMetric>

/** What each condition came to on the night, by what names it (fitness
 *  function, condition, element): its finding when it does not hold (no
 *  number yet), or null when it holds. One it could not judge is left out. */
type Judged = Map<string, Omit<Finding, 'id'> | null>

interface Night {
  judged: Judged
  /** The conditions with a measurement of the night, judged or not. */
  measured: string[]
  /** Every condition stated for the night. */
  stated: string[]
}

/** Whether `key` names the condition `name`, or it on one of the elements. */
const names = (name: string, key: string): boolean => key === name || key.startsWith(`${name}|`)

/** Measured nightly: its conditions are the night's to judge. */
function onNight(node: C4Node, trigger: string): boolean {
  const props = node as unknown as Record<string, unknown>
  return node.type === 'fitness-fn' && props.cadence === 'triggered' && props.trigger === trigger && props.invocation === 'automated'
}

/** A condition measured for each element its ADR constrains (radical sense
 *  run labels a sensor's measurements with the element) is judged on each
 *  element's own measurements and earlier nights, as radical check does. */
function perElement(stated: Condition, measurements: Measurement[]): { condition: Condition; element?: string }[] {
  const measured = measurements.filter((m) => m.metric === stated.metric && ELEMENT_LABEL in m.labels
    && Object.entries(stated.labels).every(([k, v]) => m.labels[k] === v))
  const elements = [...new Set(measured.map((m) => m.labels[ELEMENT_LABEL]))].sort()
  if (!elements.length) return [{ condition: stated }]
  return elements.map((element) => ({ condition: { ...stated, labels: { ...stated.labels, [ELEMENT_LABEL]: element } }, element }))
}

/** Whether the night before was beyond its own baseline, the nights before
 *  it: a jump on one night alone may be the machine's. */
function brokeLastNight(condition: Condition, nights: Measurement[][]): boolean {
  const last = nights.at(-1) ?? []
  const at = Math.max(...last.map((m) => Date.parse(m.at)).filter(Number.isFinite))
  return last.length > 0 && evaluateMetric(condition, last, undefined, at, nights.slice(0, -1).flat()).outcome === 'failed'
}

const withUnit = (value: number, unit?: string | null): string => `${value}${unit ? ` ${unit}` : ''}`
const pairs = (of: Record<string, unknown>): string => Object.entries(of).map(([k, v]) => `${k}=${v}`).join(', ')

/** The limit a failed condition was measured beyond, in words. */
function limitOf(condition: Condition, result: Result): string {
  const b = condition.baseline
  if (!b) return `${condition.op} ${withUnit(condition.value, condition.unit)}`
  const by = b.by ? ` ${b.sign < 0 ? '-' : '+'} ${b.by}${b.percent ? '%' : ` ${b.unit}`}` : ''
  return `the baseline${by} (${result.detail})`
}

/** What the night found instead of what the condition expects. */
function actual(result: Result): string {
  if (result.outcome === 'stale') return `only a stale measurement, ${result.detail}`
  if (result.outcome === 'invalid') return `cannot be evaluated: ${result.detail}`
  const m = result.measurement
  if (result.outcome !== 'failed' || !m) return 'nothing measured'
  const where = [pairs(m.labels), `${m.source}, ${m.at}`, ...(m.context ? [pairs(m.context)] : [])].join('; ')
  return `${withUnit(m.value, m.unit)} (${where})${result.detail ? `; ${result.detail}` : ''}`
}

/** The finding of a condition the night measured beyond its limit, or
 *  measured nothing for. */
function findingOf(node: C4Node, on: string, key: string, condition: Condition, result: Result, options: NightlyOptions): Omit<Finding, 'id'> {
  const day = new Date(options.now).toISOString().slice(0, 10)
  const commit = options.commit?.slice(0, 8)
  const failed = result.outcome === 'failed'
  const m = result.measurement
  return {
    title: failed && m
      ? `${node.label}${on}: ${condition.metric} measured ${withUnit(m.value, m.unit)}, beyond ${limitOf(condition, result)}`
      : `${node.label}${on}: the night measured no ${condition.metric}`,
    source: 'sense',
    status: 'open',
    rule: `Fitness function "${node.label}"`,
    signature: `${key}|${failed ? 'failed' : 'not-measured'}`,
    round: 'nightly',
    ...(commit ? { commit } : {}),
    found: day,
    nights: condition.baseline && failed ? 2 : 1,
    seen: day,
    steps: [
      `The nightly workflow (.github/workflows/nightly.yml) measures ${condition.metric}${commit ? ` on commit ${commit}` : ''}${options.run ? ` (${options.run})` : ''}`,
      `radical check reads the condition "${condition.raw}" of fitness function "${node.label}"`,
    ],
    detail: `Expected: ${condition.raw}\nActual: ${actual(result)}`,
  }
}

/** The conditions the night judges. `nights` are the earlier ones'
 *  measurements, the oldest first. */
function judgeNight(nodes: C4Node[], measurements: Measurement[], options: NightlyOptions, nights: Measurement[][]): Night {
  const baseline = nights.flat()
  const judged: Judged = new Map()
  const measured: string[] = []
  const statedNames: string[] = []
  const unmeasured = new Set<string>()
  const labelOf = new Map(nodes.map((n) => [n.id, n.label]))
  for (const node of nodes.filter((n) => onNight(n, options.trigger))) {
    const props = node as unknown as Record<string, unknown>
    const maxAge = parseMaxAge(props.max_age) ?? undefined
    for (const stated of parseConditions(props.metrics)) {
      if (stated.kind !== 'metric' || stated.metric === REVIEW_METRIC) continue
      statedNames.push(`sense|${node.id}|${stated.raw}`)
      for (const { condition, element } of perElement(stated, measurements)) {
        const key = `sense|${node.id}|${condition.raw}${element ? `|${element}` : ''}`
        const result = evaluateMetric(condition, measurements, maxAge, options.now, baseline)
        if (result.measurement && result.outcome !== 'stale') measured.push(key)
        // Measured, but no earlier night to compare with yet: nothing wrong.
        if (result.outcome === 'not-run' && result.measurement) continue
        const once = condition.baseline && result.outcome === 'failed' && !brokeLastNight(condition, nights)
        const on = element ? ` (${labelOf.get(element) ?? element})` : ''
        const finding = result.outcome === 'passed' || once ? null : findingOf(node, on, key, condition, result, options)
        // Nothing measured says the same for each condition on the metric:
        // the first speaks for them all.
        if (finding && result.outcome !== 'failed') {
          if (unmeasured.has(finding.title)) continue
          unmeasured.add(finding.title)
        }
        judged.set(key, finding)
      }
    }
  }
  return { judged, measured, stated: statedNames }
}

/** What the standing pull request holds after a night. */
export interface NightlyProposal {
  findings: Finding[]
  /** New since the night before. */
  came: Finding[]
  /** Proposed until now, and no longer: the condition holds again, or the
   *  model no longer states it. */
  went: Finding[]
}

/** A proposed finding after the night, or null when it is proposed no
 *  longer: its condition holds again, is measured again (a finding that
 *  nothing measured it), or is no longer stated. What a person decided
 *  stays, and so does what the night measured nothing to judge by. */
function afterNight(old: Finding, { judged, measured, stated }: Night): Finding | null {
  if (old.status !== 'open') return old
  const key = old.signature.slice(0, old.signature.lastIndexOf('|'))
  const now = judged.get(key)
  if (now?.signature === old.signature) {
    const nights = (old.nights ?? 1) + (old.seen === now.seen ? 0 : 1)
    return { ...now, id: old.id, found: old.found, nights, ...(old.notes ? { notes: old.notes } : {}) }
  }
  if (!stated.some((name) => names(name, key))) return null
  // Without a measurement it names no element, with one it may.
  if (old.signature.endsWith('|not-measured') && measured.some((m) => names(key, m))) return null
  return !judged.has(key) || now?.signature.endsWith('|not-measured') ? old : null
}

/** The findings the night's `measurements` give for `nodes`, beside those
 *  `main` has open, with what is `proposed` already brought up to date. */
export function nightlyProposal(nodes: C4Node[], measurements: Measurement[], main: Finding[], proposed: Finding[], options: NightlyOptions, nights: Measurement[][] = []): NightlyProposal {
  const night = judgeNight(nodes, measurements, options, nights)
  // What needs no proposing: open on main, or proposed above.
  const said = new Set(main.filter((f) => OPEN.has(f.status)).map((f) => f.signature))
  // Merged meanwhile: main has it, open or decided.
  const merged = new Set(main.map((f) => `${f.id} ${f.signature}`))
  const kept: Finding[] = []
  const went: Finding[] = []
  for (const old of proposed) {
    if (said.has(old.signature) || merged.has(`${old.id} ${old.signature}`)) continue
    const now = afterNight(old, night)
    if (now) {
      said.add(now.signature)
      kept.push(now)
    } else went.push(old)
  }
  // A number main took meanwhile, or one that went tonight, is not given
  // to another finding.
  const onMain = new Set(main.map((f) => f.id))
  const taken = new Set([...onMain, ...proposed.map((f) => f.id)])
  const numbered = (f: Omit<Finding, 'id'>): Finding => {
    const id = nextFindingId(taken)
    taken.add(id)
    return { ...f, id }
  }
  const stayed = kept.map((f) => (onMain.has(f.id) ? numbered(f) : f))
  const came = [...night.judged.values()].filter((f) => f !== null && !said.has(f.signature)).map((f) => numbered(f!))
  return { findings: [...stayed, ...came].sort((a, b) => (a.id < b.id ? -1 : 1)), came, went }
}

/** The findings the night's `measurements` give for `nodes`, not counting
 *  those an open finding in `existing` already says. */
export function nightlyFindings(nodes: C4Node[], measurements: Measurement[], existing: Finding[], options: NightlyOptions, nights: Measurement[][] = []): Finding[] {
  return nightlyProposal(nodes, measurements, existing, [], options, nights).findings
}

/** The standing pull request's text. */
export function proposalBody({ findings }: NightlyProposal, run?: string): string {
  const cell = (s: string): string => s.replace(/\\/g, '\\\\').replace(/\|/g, '\\|')
  return [
    `The nightly sensors broke these conditions of the model${run ? ` (last night: ${run})` : ''}.`,
    '',
    '| Finding | What is wrong | Since | Nights |',
    '| --- | --- | --- | --- |',
    ...findings.map((f) => `| ${f.id} | ${cell(f.title)}${f.status === 'open' ? '' : ` (${f.status})`} | ${f.found} | ${f.nights ?? 1} |`),
    '',
    'Each is a file in `.radical/crucible/findings/`. Fix the cause, or decide that the condition is wrong and change it in the model: the next night then takes the finding out. Merged, the findings wait on main, open.',
    '',
    'Every night writes this branch anew from main. Of what people change here it keeps the findings\' own files: a note, or another status.',
    '',
  ].join('\n')
}

/** What came and what went on a night, or null when nothing did. */
export function proposalComment({ came, went }: NightlyProposal, run?: string): string | null {
  if (!came.length && !went.length) return null
  const list = (title: string, findings: Finding[]): string[] => (findings.length ? [`**${title}**`, '', ...findings.map((f) => `- ${f.id} ${f.title}`), ''] : [])
  return [...list('New', came), ...list('No longer found', went), ...(run ? [run, ''] : [])].join('\n')
}

/** The measurements in `paths`: radical-metrics/1 files, or folders of them. */
function readMeasurements(paths: string[]): Measurement[] {
  const files = paths.flatMap((p) => (statSync(p).isDirectory() ? readdirSync(p).filter((f) => f.endsWith('.json')).map((f) => join(p, f)) : [p]))
  return files.flatMap((f) => parseMetricsFile(readFileSync(f, 'utf8'), f))
}

/** The earlier nights in `paths`, the oldest first: the history names each
 *  file <night>_<file>.json (nightly.yml). */
function readNights(paths: string[]): Measurement[][] {
  const nights = new Map<string, Measurement[]>()
  for (const p of paths) {
    for (const file of statSync(p).isDirectory() ? readdirSync(p).filter((f) => f.endsWith('.json')).map((f) => join(p, f)) : [p]) {
      const night = basename(file, '.json').split('_')[0]
      nights.set(night, [...(nights.get(night) ?? []), ...parseMetricsFile(readFileSync(file, 'utf8'), file)])
    }
  }
  return [...nights].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, measurements]) => measurements)
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      metrics: { type: 'string', multiple: true }, baseline: { type: 'string', multiple: true }, trigger: { type: 'string' }, commit: { type: 'string' }, run: { type: 'string' },
      proposed: { type: 'string' }, body: { type: 'string' }, comment: { type: 'string' },
    },
  })
  const [folder, findingsDir] = positionals
  if (!folder || !findingsDir || !values.trigger) throw new Error('usage: nightly-findings <model folder> <findings folder> --metrics <file|dir> --trigger <event>')
  const files = await new MdFolderSession(diskFolderStorage(resolve(folder)), { writeCache: false }).readAll()
  const { data } = deserializeFromMdFolder(files)
  const there = (p: string): boolean => { try { statSync(p); return true } catch { return false } }
  const measurements = readMeasurements((values.metrics ?? []).filter(there))
  const nights = readNights((values.baseline ?? []).filter(there))
  const proposed = values.proposed && there(values.proposed) ? readFindings(values.proposed).filter((f) => f.source === 'sense') : []
  const proposal = nightlyProposal(data.nodes, measurements, readFindings(findingsDir), proposed, { trigger: values.trigger, commit: values.commit, run: values.run, now: Date.now() }, nights)
  for (const finding of proposal.findings) console.log(writeFinding(findingsDir, finding))
  if (values.body) writeFileSync(values.body, proposalBody(proposal, values.run))
  const comment = proposalComment(proposal, values.run)
  if (values.comment && comment) writeFileSync(values.comment, comment)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error((error as Error).message)
    process.exit(2)
  })
}

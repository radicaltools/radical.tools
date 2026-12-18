// What `radical sense run` runs, worked out before anything runs, so that a
// dry run shows the very commands a run starts (ADR What a sensor prints is
// not shown): each measure line of the fitness functions triggered on an
// event, the sensor it names and the elements it is run for.

import { join } from 'node:path'
import { ELEMENT_LABEL, REVIEW_METRIC, isSensorName, parseConditions, parseMeasure, type Condition, type MeasureLine } from '@radical/common/check'
import type { C4Node } from '@radical/common/c4'
import { originOf } from '@radical/common/model'
import { SENSORS_FILE, type RepositorySensor } from './repositorySensors'

/** One run of a sensor: for an element, or once. */
export interface Step {
  element: C4Node | null
  /** The context a command gets, as JSON. */
  context?: string
  /** Where what it measured goes, what the sensor writes itself, and what
   *  its command prints (--log). */
  file: string
  metricsOut?: string
  log?: string
  /** The words radical sense gets: the adapter first. */
  args: string[]
}

/** A measure line with its runs. */
export interface PlannedLine {
  node: C4Node
  line: MeasureLine
  /** Why the line cannot run, when it cannot. */
  problem?: string
  /** The file that names its sensor; none for an adapter the line names. */
  from?: string
  /** The metrics it is known to measure; empty when only its run says. */
  metrics: string[]
  /** The directory it runs in. */
  cwd: string
  /** The command's or the adapter's words, without its context. */
  words: string[]
  steps: Step[]
}

export interface PlanInput {
  cwd: string
  /** The directories of --out and --log. */
  out: string
  log?: string
  /** The options every run gets (--context). */
  extra: string[]
  /** The model's own elements the ADRs of a fitness function constrain. */
  applied: (ff: C4Node) => C4Node[]
  context: (ff: C4Node, element: C4Node | null, metricsOut: string) => unknown
  /** Whether the run takes the lines of a sensor (--only, --except). */
  chosen: (sensor: string) => boolean
  sensors: { file: string; root: string; sensors: Record<string, RepositorySensor> } | null
}

const prop = (node: C4Node, key: string): unknown => (node as unknown as Record<string, unknown>)[key]

const slug = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'fitness-function'

type MetricCondition = Extract<Condition, { kind: 'metric' }>
/** The conditions of a fitness function a sensor has to measure for. */
export const metricConditions = (node: C4Node): MetricCondition[] => parseConditions(prop(node, 'metrics'))
  .filter((c): c is MetricCondition => c.kind === 'metric' && c.metric !== REVIEW_METRIC)

/** Whether radical sense run runs `node` on `trigger`. */
export const isDue = (node: C4Node, trigger: string): boolean =>
  node.type === 'fitness-fn' && prop(node, 'cadence') === 'triggered' && prop(node, 'trigger') === trigger && prop(node, 'invocation') === 'automated'

/** The sensors the measures of `nodes` name. */
export const sensorsOf = (nodes: C4Node[]): Set<string> => new Set(nodes.flatMap((n) => parseMeasure(prop(n, 'measure')).map((l) => l.sensor)))

/** What the command adapter measures, under the --name its arguments give. */
function commandMetrics(args: string[]): string[] {
  const own = args.includes('--') ? args.slice(0, args.indexOf('--')) : args
  const at = own.indexOf('--name')
  const name = (at >= 0 ? own[at + 1] : own.find((a) => a.startsWith('--name='))?.slice('--name='.length)) || 'command'
  return [`${name}.exit_code`, `${name}.duration`]
}
const adapterMetrics = (adapter: string, args: string[]): string[] => (adapter === 'command' ? commandMetrics(args) : [])

/** A line that names an adapter of radical sense, or no sensor there is. */
function adapterLine(node: C4Node, line: MeasureLine, base: string, input: PlanInput): PlannedLine {
  const planned = { node, line, cwd: input.cwd }
  if (!isSensorName(line.sensor)) {
    const where = input.sensors ? input.sensors.file : `the repository's ${SENSORS_FILE}`
    return { ...planned, problem: `no sensor ${line.sensor}, neither an adapter (radical sense --list) nor in ${where}.`, metrics: [], words: [], steps: [] }
  }
  const file = join(input.out, `${base}.json`)
  // The run's own options before the line's words, which may end in a
  // command after --.
  const args = [line.sensor, '--out', file, ...input.extra, ...line.args]
  return {
    ...planned, metrics: adapterMetrics(line.sensor, line.args), words: ['radical', 'sense', line.sensor, ...line.args],
    steps: [{ element: null, file, args, ...(input.log ? { log: join(input.log, `${base}.log`) } : {}) }],
  }
}

/** A line that names a sensor of the repository: run once for each element
 *  the fitness function's ADRs constrain, or once. */
function repositoryLine(node: C4Node, line: MeasureLine, base: string, sensor: RepositorySensor, elements: C4Node[], input: PlanInput): PlannedLine {
  const adapter = 'adapter' in sensor
  const words = adapter ? ['radical', 'sense', sensor.adapter, ...sensor.args, ...line.args] : [...sensor.command, ...line.args]
  const steps = (elements.length ? elements : [null]).map((element): Step => {
    const name = `${base}${element ? `-${slug(element.label)}` : ''}`
    const file = join(input.out, `${name}.json`)
    const metricsOut = join(input.out, `${name}.sensor.json`)
    const options = ['--out', file, ...(element ? ['--label', `${ELEMENT_LABEL}=${element.id}`] : []), ...input.extra]
    const step = { element, file, metricsOut, ...(input.log ? { log: join(input.log, `${name}.log`) } : {}) }
    if (adapter) return { ...step, args: [sensor.adapter, ...options, ...sensor.args, ...line.args] }
    // A command gets the context; an adapter, its arguments.
    const context = JSON.stringify(input.context(node, element, metricsOut))
    return { ...step, context, args: ['command', '--name', line.sensor, ...options, '--', ...words, '--context', context] }
  })
  return {
    node, line, from: input.sensors!.file, cwd: input.sensors!.root, words, steps,
    metrics: adapter ? adapterMetrics(sensor.adapter, sensor.args) : commandMetrics(['--name', line.sensor]),
  }
}

/** The runs of the fitness functions `due`, in the model's order. */
export function planRun(due: C4Node[], input: PlanInput): PlannedLine[] {
  return due.flatMap((node) => {
    const elements = input.applied(node)
    // Another model's fitness function measures only the elements of this
    // model its ADR constrains; its built-in sensors are its own model's.
    if (originOf(node) && !elements.length) return []
    const lines = parseMeasure(prop(node, 'measure'))
    // Numbered before the sensors are chosen, so that two jobs name no file alike.
    return lines.map((line, i) => ({ line, i })).filter(({ line }) => input.chosen(line.sensor)).map(({ line, i }) => {
      const base = `${slug(node.label)}${lines.length > 1 ? `-${i + 1}` : ''}`
      const sensor = input.sensors?.sensors[line.sensor]
      return sensor ? repositoryLine(node, line, base, sensor, elements, input) : adapterLine(node, line, base, input)
    })
  })
}

/** What a run on `trigger` leaves out: the events the model's other
 *  automated fitness functions are triggered on, and how many are measured
 *  continually or fall due after a time. Empty when there are none. */
export function leftOut(nodes: C4Node[], trigger: string): string {
  const others = nodes.filter((n) => n.type === 'fitness-fn' && !originOf(n) && prop(n, 'invocation') === 'automated' && parseMeasure(prop(n, 'measure')).length && !isDue(n, trigger))
  const events = [...new Set(others.filter((n) => prop(n, 'cadence') === 'triggered' && prop(n, 'trigger')).map((n) => String(prop(n, 'trigger'))))].sort()
  const timed = others.filter((n) => prop(n, 'cadence') === 'continual' || prop(n, 'cadence') === 'temporal').length
  const one = timed === 1
  return [
    events.length ? `Others are triggered on ${events.join(', ')}.` : '',
    timed ? `${timed} ${one ? 'is' : 'are'} continual or temporal: sense run runs only triggered ones, so measure ${one ? 'it' : 'them'} with radical sense <adapter>.` : '',
  ].filter(Boolean).join(' ')
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`
/** A word as a shell would need it written. */
const quoted = (word: string): string => (/^[\w./:=@%+,-]+$/.test(word) ? word : `'${word.replace(/'/g, `'\\''`)}'`)
const row = (name: string, text: string): string => `  ${name.padEnd(11)}${text}`

function formatLine({ node, line, problem, from, metrics, cwd, words, steps }: PlannedLine): string[] {
  const out = ['', `${node.label}: ${line.raw}`]
  if (problem) return [...out, row('cannot run', problem)]
  const context = steps.some((s) => s.context)
  const perElement = steps.some((s) => s.element)
  out.push(
    row('runs', `${words.map(quoted).join(' ')}${context ? ' --context <json>' : ''}`),
    row('in', cwd),
    row('named in', from ?? 'the fitness function (an adapter of radical sense)'),
    row('times', perElement ? `${steps.length}, once for each element its ADR constrains` : '1'),
  )
  for (const s of steps) {
    if (s.element) out.push(`    ${s.element.label} (${s.element.type})`)
    if (s.context) out.push(`      --context ${s.context}`)
  }
  if (metrics.length) out.push(row('measures', `${metrics.join(', ')}${context ? ', and what it writes to metricsOut' : ''}`))
  const conditions = metricConditions(node)
  if (conditions.length) out.push(row('judged by', conditions.map((c) => c.raw).join('; ')))
  return out
}

/** What --dry-run prints. `rest`: what the run leaves out (leftOut). */
export function formatDryRun(trigger: string, lines: PlannedLine[], rest: string): string {
  const runs = lines.reduce((n, l) => n + l.steps.length, 0)
  const functions = new Set(lines.map((l) => l.node.id)).size
  return [
    `radical sense run --trigger ${trigger} would make ${plural(runs, 'run')} for ${plural(functions, 'fitness function')}. Nothing was run.`,
    ...lines.flatMap(formatLine),
    ...(rest ? ['', rest] : []),
  ].join('\n')
}

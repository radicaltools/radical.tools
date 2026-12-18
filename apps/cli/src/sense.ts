import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { ELEMENT_LABEL, MEASUREMENTS_FILE, addReview, appliedElements, latestMeasurement, mergeMeasurements, metricsFileProblems, parseBaselineStore, parseMeasurementStore, parseMetricsFile, serializeMeasurementStore, serializeMetricsFile, type Measurement } from '@radical/common/check'
import type { C4Node, DiagramData } from '@radical/common/c4'
import { MD_MANIFEST_FILE, deserializeFromMdFolder } from '@radical/common/formats/mdFolder'
import { originModel, originOf } from '@radical/common/model'
import { MdFolderSession } from '@radical/common/formats/mdFolderSync'
import { diskFolderStorage } from '@radical/node-files/diskFolderStorage'
import { readEditorStateFile } from '@radical/node-files/selectionFile'
import { writeBeside, type Io } from './check'
import { SENSORS_FILE, repositorySensors } from './repositorySensors'
import { REVIEWS_FILE as REPOSITORY_REVIEWS, elementPaths, mappingRoot, readRepositoryMapping, type MappedElement } from '@radical/node-files/repositoryLayout'
import { repositoryPart } from '@radical/common/repositoryMapping'
import { modelFolderArg } from './modelFolder'
import { composeFolder, federationOthers } from './federation'
import { formatDryRun, isDue, leftOut, metricConditions, planRun, sensorsOf, type PlannedLine, type Step } from './senseRunPlan'
import { SENSOR_ADAPTERS, sensorAdapter } from './sensors/registry'

export const SENSE_USAGE = `Usage: radical sense <adapter> [input] [options]
       radical sense run --trigger <event> --out <dir> [--only <sensor>]… [--except <sensor>]…
                         [--log <dir>] [--dry-run] [--folder <dir>] [--context <k=v>]
       radical sense review <name> --passed|--failed --by <who> [--note <text>] [--folder <dir>]

Measures with one sensor adapter and keeps what it measured beside the model,
in .state/measurements.json, for radical check and Studio's Inspector. A
sensor only measures: the conditions in the model's metrics judge the values.

  --folder <dir>      the model folder (default: the working directory)
  --out <file>        write a radical-metrics/1 file there instead (an artifact
                      for the job that runs radical check --metrics)
  --log <file>        keep what the command a sensor runs printed, in this file.
                      It is never shown: it may hold secrets
  --label <k=v>       a label on every measurement, which conditions match
                      (\`api.latency.p95{env=staging} <= 300 ms\`); repeat for more
  --context <k=v>     where it was measured (a commit, a run), shown, not matched
  --list              list the adapters

run measures what the model says: every line of the measure of each
automated fitness function triggered on <event> (pull-request, nightly,
weekly, release, deploy), with its adapter, into one radical-metrics/1 file
a line in <dir>. It names each line it could not measure, and each condition
of those fitness functions nothing in the run measured. Continual and
temporal fitness functions are not run: they have no event. With --only it runs
the lines that name that sensor, with --except all the others (repeat either
for more): jobs of one pipeline then share a trigger, each measuring what it
has the inputs for. A line may name a
sensor of the repository's ${SENSORS_FILE} instead of an adapter: its
command runs from the repository's root once for each of the model's
elements the fitness function's ADR constrains (also an ADR of a model it
depends on, deps.json), with --context <json> (the fitness function, the
ADR, the element with its paths from .radical/radical.json, metricsOut: a
file it may write radical-metrics/1 measurements to), measured as
<sensor>.exit_code and <sensor>.duration labelled element=<id>.

  --dry-run           show what would run and run nothing: each command whole,
                      the file that names it, the elements it runs for
  --log <dir>         keep what each command printed, a file a run in <dir>

A sensor runs with your rights, on your machine or the CI job's. Read a
change to ${SENSORS_FILE} as you read one to a workflow.

review records a person's review of a manual fitness function in the
repository's .radical/reviews.json, kept in git; its \`review(<name>)
passed\` condition reads the latest review of <name>.

Adapters:
${SENSOR_ADAPTERS.map((a) => `  ${a.name.padEnd(18)}${a.description}`).join('\n')}
radical sense <adapter> --help shows an adapter's own options.

Exit status: 0 measured (whatever the values), 2 nothing measured (run: a\nline could not be measured).`

const COMMON = {
  folder: { type: 'string' },
  out: { type: 'string' },
  log: { type: 'string' },
  label: { type: 'string', multiple: true },
  context: { type: 'string', multiple: true },
  list: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h', default: false },
} as const

function pairs(list: string[] | undefined, option: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const item of list ?? []) {
    const m = /^([\w.-]+)=(.*)$/.exec(item)
    if (!m) throw new Error(`--${option} ${item} is not <name>=<value>`)
    out[m[1]] = m[2]
  }
  return out
}

/** A node's own properties, for a sensor's context: what the model states
 *  about it beyond its place on a canvas. */
function properties(node: C4Node): Record<string, unknown> {
  const { id: _id, type: _type, label: _label, x: _x, y: _y, width: _w, height: _h, collapsed: _c, parentId: _p, origin: _o, ...rest } = node as C4Node & { origin?: string }
  return rest
}

/** What a sensor of the repository gets in --context: the fitness function,
 *  the ADR and the element it measures. */
export interface SensorContext {
  fitnessFunction: { id: string; label: string; model: string; properties: Record<string, unknown> }
  adr: { id: string; label: string; model: string } | null
  /** `paths`: where the repository builds it, from .radical/radical.json
   *  (its nearest mapped ancestor's), from the repository's root. */
  element: { id: string; label: string; type: string; technology: string | null; parent: { id: string; label: string; type: string } | null; paths: string[]; properties: Record<string, unknown> } | null
  /** A file the sensor may write radical-metrics/1 measurements to. */
  metricsOut: string
}

/** The fitness functions' elements and the context their sensors get. */
function sensorModel(data: Pick<DiagramData, 'nodes' | 'relations'>, name: string, mapped: MappedElement[]) {
  const nodes = Object.fromEntries(data.nodes.map((n) => [n.id, n]))
  const check = { nodes, relations: Object.fromEntries(data.relations.map((r) => [r.id, r])) }
  const modelOf = (n: C4Node): string => { const o = originOf(n); return o ? originModel(o) : name }
  const adrsOf = (ff: C4Node): C4Node[] => data.relations
    .filter((r) => r.relationType === 'implements' && r.sourceId === ff.id && nodes[r.targetId]?.type === 'adr').map((r) => nodes[r.targetId])
  return {
    /** The model's own elements the ADRs `ff` implements constrain. */
    applied: (ff: C4Node): C4Node[] => appliedElements(check as never, ff).filter((n) => !originOf(n)),
    context: (ff: C4Node, element: C4Node | null, metricsOut: string): SensorContext => {
      const adr = (element && adrsOf(ff).find((a) => data.relations.some((r) => r.relationType === 'constrains' && r.sourceId === a.id && r.targetId === element.id))) ?? adrsOf(ff)[0]
      const parent = element?.parentId ? nodes[element.parentId] : undefined
      return {
        fitnessFunction: { id: ff.id, label: ff.label, model: modelOf(ff), properties: properties(ff) },
        adr: adr ? { id: adr.id, label: adr.label, model: modelOf(adr) } : null,
        element: element ? {
          id: element.id, label: element.label, type: element.type,
          technology: typeof (element as { technology?: unknown }).technology === 'string' ? (element as { technology: string }).technology : null,
          parent: parent ? { id: parent.id, label: parent.label, type: parent.type } : null,
          paths: elementPaths(mapped, element.id, (id) => nodes[id]?.parentId),
          properties: properties(element),
        } : null,
        metricsOut,
      }
    },
  }
}

/** Runs one step of a plan and reads what it measured; null when it could
 *  not be measured, the reason said. */
async function runStep({ node, line, cwd }: PlannedLine, step: Step, io: Io, now: () => Date): Promise<Measurement[] | null> {
  const what = step.element ? ` for ${step.element.label}` : ''
  if (step.metricsOut) {
    await mkdir(dirname(step.metricsOut), { recursive: true })
    await rm(step.metricsOut, { force: true })
  }
  const errors: string[] = []
  const [adapter, ...args] = step.args
  const code = await senseCommand(
    [adapter, ...(step.log ? ['--log', step.log] : []), ...args],
    { ...io, cwd, err: (text) => { errors.push(text); io.err(text) } }, now, (text) => io.err(`${node.label}${what}: ${text}`),
  )
  if (code !== 0) {
    io.err(`${node.label}: cannot measure "${line.raw}"${what}: ${errors[0]?.split('\n')[0] ?? `exit status ${code}`}`)
    return null
  }
  io.out(`${node.label}: measured "${line.raw}"${what} into ${step.file}`)
  const measured = parseMetricsFile(await readFile(step.file, 'utf8'), step.file)
  try {
    return [...measured, ...await ownMeasurements(line.sensor, step, now)]
  } catch (error) {
    await rm(step.metricsOut!, { force: true })
    io.err(`${node.label}: sensor ${line.sensor} wrote no radical-metrics/1 to metricsOut: ${(error as Error).message}`)
    return null
  }
}

/** What a sensor measured itself, in metricsOut, labelled with the element
 *  as its exit code is; none when it wrote nothing. */
async function ownMeasurements(sensor: string, { metricsOut, element }: Step, now: () => Date): Promise<Measurement[]> {
  const written = metricsOut ? await readFile(metricsOut, 'utf8').catch(() => null) : null
  if (written === null) return []
  const text = serializeMetricsFile({
    source: sensor, at: now().toISOString(),
    measurements: parseMetricsFile(written, sensor).map(({ source: _s, at: _a, context: _c, ...m }) => ({ ...m, labels: { ...m.labels, ...(element ? { [ELEMENT_LABEL]: element.id } : {}) } })),
  })
  await writeFile(metricsOut!, text)
  return parseMetricsFile(text, sensor)
}

/** Names each condition no measurement of the run matches: a wrong name, or
 *  one another job measures. Only a run knows what a sensor measures. A
 *  fitness function with a line not measured has said why already. */
function sayUnmatched(measuredBy: Map<C4Node, Measurement[] | null>, whole: Measurement[], io: Io): void {
  for (const [node, found] of measuredBy) {
    if (!found) continue
    const names = [...new Set(found.map((m) => m.metric))].sort()
    for (const c of metricConditions(node).filter((c) => !latestMeasurement(c, whole))) {
      const instead = names.includes(c.metric) ? `${c.metric} was measured with other labels` : `its sensors measured ${names.join(', ')}`
      io.err(`${node.label}: nothing this run measured matches ${c.raw}; ${instead}. Unless another job measures it, the condition is never judged.`)
    }
  }
}

/** `radical sense run`: the measure lines of the fitness functions triggered
 *  on the event, each run with its adapter into a file of the directory. */
async function runCommand(args: string[], io: Io, now: () => Date): Promise<number> {
  let parsed
  try {
    parsed = parseArgs({ args, options: { trigger: { type: 'string' }, out: { type: 'string' }, log: { type: 'string' }, 'dry-run': { type: 'boolean', default: false }, only: { type: 'string', multiple: true }, except: { type: 'string', multiple: true }, folder: { type: 'string' }, context: { type: 'string', multiple: true } } })
  } catch (error) {
    io.err(`${(error as Error).message}\n\n${SENSE_USAGE}`)
    return 2
  }
  const { values } = parsed
  const { trigger, out, log, only, except, folder: given, context } = values
  if (!trigger || (!out && !values['dry-run'])) { io.err(SENSE_USAGE); return 2 }
  if (only && except) { io.err(`Give --only or --except, not both.\n\n${SENSE_USAGE}`); return 2 }
  const named = await modelFolderArg(given, io.cwd)
  const folder = resolve(io.cwd, named)
  let nodes
  let model
  let sensors
  try {
    if (!(await stat(join(folder, MD_MANIFEST_FILE)).then((s) => s.isFile(), () => false))) throw new Error(`no ${MD_MANIFEST_FILE}`)
    const files = await new MdFolderSession(diskFolderStorage(folder), { writeCache: false }).readAll()
    const own = deserializeFromMdFolder(files).data
    // With deps.json: also the fitness functions of the models it depends on.
    const federation = await composeFolder(folder)
    const others = federation ? federationOthers(files, federation.fetched) : null
    const mapping = await readRepositoryMapping(folder)
    // A repository of one system model measures what it builds.
    const whole = { nodes: [...own.nodes, ...others?.nodes ?? []], relations: [...own.relations, ...others?.relations ?? []] }
    const part = mapping?.model ? repositoryPart(whole, mapping.implements) : whole
    nodes = part.nodes
    model = sensorModel(part, federation?.deps.name || basename(folder), mapping?.implements ?? [])
    sensors = await repositorySensors(folder)
  } catch (error) {
    io.err(`Cannot read the model folder ${named}: ${(error as Error).message}`)
    return 2
  }
  const due = nodes.filter((n) => isDue(n, trigger))
  // A misspelt name would leave its fitness functions unmeasured in every job.
  const measuring = sensorsOf(due)
  const unknown = (only ?? except ?? []).filter((name) => !measuring.has(name))
  if (unknown.length) {
    io.err(`No fitness function triggered on ${trigger} measures with ${unknown.join(', ')}; the sensors they name: ${[...measuring].sort().join(', ') || 'none'}.`)
    return 2
  }
  const chosen = (sensor: string): boolean => (only ? only.includes(sensor) : !except?.includes(sensor))
  const planned = planRun(due, {
    cwd: io.cwd, out: out === undefined ? '<out>' : resolve(io.cwd, out), ...(log === undefined ? {} : { log: resolve(io.cwd, log) }),
    extra: (context ?? []).flatMap((c) => ['--context', c]), applied: model.applied, context: model.context, sensors, chosen,
  })
  const rest = leftOut(nodes, trigger)
  if (!planned.length) {
    io.out(`No automated fitness function triggered on ${trigger} has a measure.${rest ? ` ${rest}` : ''}`)
    return 0
  }
  if (values['dry-run']) {
    io.out(formatDryRun(trigger, planned, rest))
    return planned.some((l) => l.problem) ? 2 : 0
  }
  /** What each fitness function's sensors measured; null once one could not. */
  const measuredBy = new Map<C4Node, Measurement[] | null>()
  const whole: Measurement[] = []
  for (const line of planned) {
    if (line.problem) io.err(`${line.node.label}: cannot measure "${line.line.raw}": ${line.problem}`)
    const before = measuredBy.get(line.node)
    let found = line.problem || before === null ? null : before ?? []
    for (const step of line.steps) {
      const measured = await runStep(line, step, io, now)
      whole.push(...measured ?? [])
      found = found && measured && [...found, ...measured]
    }
    measuredBy.set(line.node, found)
  }
  // One with a line left to another job is not wholly measured here.
  sayUnmatched(new Map([...measuredBy].filter(([node]) => [...sensorsOf([node])].every(chosen))), whole, io)
  return [...measuredBy.values()].includes(null) ? 2 : 0
}

/** `radical sense review`: a person's review, added to .radical/reviews.json. */
async function reviewCommand(args: string[], io: Io, now: () => Date): Promise<number> {
  let parsed
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: { passed: { type: 'boolean', default: false }, failed: { type: 'boolean', default: false }, by: { type: 'string' }, note: { type: 'string' }, folder: { type: 'string' } } })
  } catch (error) {
    io.err(`${(error as Error).message}\n\n${SENSE_USAGE}`)
    return 2
  }
  const { values, positionals } = parsed
  const name = positionals.join(' ').trim()
  if (!name || values.passed === values.failed || !values.by?.trim()) {
    io.err(`radical sense review needs the name of what was reviewed, one of --passed and --failed, and --by.\n\n${SENSE_USAGE}`)
    return 2
  }
  const folder = resolve(io.cwd, await modelFolderArg(values.folder, io.cwd))
  if (!(await stat(join(folder, MD_MANIFEST_FILE)).then((s) => s.isFile(), () => false))) {
    io.err(`${values.folder ?? 'The working directory'} is no model folder (no ${MD_MANIFEST_FILE}); name one with --folder.`)
    return 2
  }
  // In the repository's .radical/reviews.json, beside how it meets the model.
  const path = join(await mappingRoot(folder), REPOSITORY_REVIEWS)
  const existing = await readFile(path, 'utf8').catch(() => undefined)
  const result = values.passed ? 'passed' : 'failed'
  let text
  try {
    text = addReview(existing, { name, result, by: values.by.trim(), at: now().toISOString(), ...(values.note?.trim() ? { note: values.note.trim() } : {}) })
  } catch (error) {
    io.err(`Cannot read ${REPOSITORY_REVIEWS}: ${(error as Error).message}`)
    return 2
  }
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text, 'utf8')
  io.out(`Recorded in ${REPOSITORY_REVIEWS}: ${name} ${result}, by ${values.by.trim()}. Commit it.`)
  return 0
}

/** Runs `radical sense` with `args` (after the command name); returns the exit status.
 *  `say`: how what an adapter says beside its values is shown. */
export async function senseCommand(args: string[], io: Io, now: () => Date = () => new Date(), say: (text: string) => void = io.err): Promise<number> {
  if (args[0] === 'run') return runCommand(args.slice(1), io, now)
  if (args[0] === 'review') return reviewCommand(args.slice(1), io, now)
  const name = args[0] && !args[0].startsWith('-') ? args[0] : undefined
  const adapter = name ? sensorAdapter(name) : undefined
  if (!name) {
    if (args.includes('--list')) { for (const a of SENSOR_ADAPTERS) io.out(`${a.name.padEnd(18)}${a.description}`); return 0 }
    if (args.includes('--help') || args.includes('-h')) { io.out(SENSE_USAGE); return 0 }
    io.err(SENSE_USAGE)
    return 2
  }
  if (!adapter) {
    io.err(`No sensor adapter ${name}. The adapters: ${SENSOR_ADAPTERS.map((a) => a.name).join(', ')}.`)
    return 2
  }
  // A command's own words follow --, untouched.
  const dash = args.indexOf('--')
  const own = dash < 0 ? args.slice(1) : args.slice(1, dash)
  const after = dash < 0 ? [] : args.slice(dash + 1)
  let parsed
  try {
    parsed = parseArgs({ args: own, allowPositionals: true, options: { ...COMMON, ...(adapter.options ?? {}) } })
  } catch (error) {
    io.err(`${(error as Error).message}\n\n${adapter.usage}`)
    return 2
  }
  const { values, positionals } = parsed as { values: Record<string, string | boolean | string[] | undefined>; positionals: string[] }
  if (values.help) { io.out(adapter.usage); return 0 }

  let labels: Record<string, string>
  let context: Record<string, string>
  try {
    labels = pairs(values.label as string[] | undefined, 'label')
    context = pairs(values.context as string[] | undefined, 'context')
  } catch (error) {
    io.err((error as Error).message)
    return 2
  }
  const options = Object.fromEntries(Object.entries(values).filter(([k]) => !(k in COMMON)))
  // What was measured before where this run goes: the --out file, or the
  // model folder's store (radical sense machine --again reads it).
  const previous = typeof values.out === 'string'
    ? await readFile(resolve(io.cwd, values.out), 'utf8').then((text) => parseMetricsFile(text, values.out as string), () => [])
    : await modelFolderArg(typeof values.folder === 'string' ? values.folder : undefined, io.cwd)
      .then((named) => readEditorStateFile(resolve(io.cwd, named), MEASUREMENTS_FILE)).then((text) => parseMeasurementStore(text ?? ''), () => [])
  // This run's output alone: one file holds one run.
  const log = typeof values.log === 'string' ? resolve(io.cwd, values.log) : undefined
  if (log) await rm(log, { force: true })
  let measured
  try {
    measured = await adapter.measure({ args: [...positionals, ...after], options, cwd: io.cwd, previous, log, say })
  } catch (error) {
    io.err(`radical sense ${adapter.name}: ${(error as Error).message}\n\n${adapter.usage}`)
    return 2
  }

  const text = serializeMetricsFile({
    source: adapter.name,
    at: now().toISOString(),
    ...(Object.keys(context).length ? { context } : {}),
    measurements: measured.map((m) => ({ ...m, ...(Object.keys(labels).length || m.labels ? { labels: { ...(m.labels ?? {}), ...labels } } : {}) })),
  })
  const problems = metricsFileProblems(JSON.parse(text))
  if (problems.length) {
    io.err(`radical sense ${adapter.name} measured something that is no radical-metrics/1: ${problems.join('; ')}`)
    return 2
  }
  if (typeof values.out === 'string') {
    await writeBeside(resolve(io.cwd, values.out), text)
  } else {
    const folder = resolve(io.cwd, await modelFolderArg(typeof values.folder === 'string' ? values.folder : undefined, io.cwd))
    if (!(await stat(join(folder, MD_MANIFEST_FILE)).then((s) => s.isFile(), () => false))) {
      io.err(`${typeof values.folder === 'string' ? values.folder : 'The working directory'} is no model folder (no ${MD_MANIFEST_FILE}); name one with --folder, or write a file with --out.`)
      return 2
    }
    const store = join(folder, MEASUREMENTS_FILE)
    const kept = await readEditorStateFile(folder, MEASUREMENTS_FILE) ?? ''
    const existing = parseMeasurementStore(kept)
    await writeBeside(store, serializeMeasurementStore(mergeMeasurements(existing, parseMetricsFile(text, adapter.name)), parseBaselineStore(kept)))
  }
  for (const m of measured) io.out(`${m.metric} ${m.value}${m.unit ? ` ${m.unit}` : ''}`)
  return 0
}

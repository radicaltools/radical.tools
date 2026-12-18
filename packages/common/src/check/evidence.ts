// ─── radical check: evidence ─────────────────────────────────────────────────
//
// What the test reports and the measurements say about the model: each
// scenario and fitness function by the conditions in its `metrics`, and
// from them each requirement (by the scenarios that verify it) and each ADR
// (by the fitness functions that implement it). Studio and the MCP server
// can read it from a file beside the model; it never goes into the model's
// own files.

import type { C4Node, C4Relation } from '../c4'
import { originOf } from '../model'
import type { CheckModel } from './rules'
import { findTests, outcomeOf, rebindTests, type TestId, type TestStatus } from './reports'
import { REVIEW_METRIC, evaluateMetric, latestMeasurement, parseCombine, parseCondition, parseConditions, parseMaxAge, type Combine, type Condition, type Measurement } from './metrics'

/** A test id's outcome; `not-found` when its file ran but no test has its
 *  title, `not-run` when no report has its file. */
export type TestOutcome = TestStatus | 'not-found' | 'not-run'

/** A condition's outcome: a test's, or a metric condition's (`stale` when
 *  the latest measurement is older than the element's max_age, `not-run`
 *  when nothing measured it, `invalid` when it cannot be evaluated). */
export type ConditionOutcome = TestOutcome | 'stale' | 'invalid'

/** A scenario's or fitness function's status. */
export type CheckedStatus = 'passed' | 'failed' | 'stale' | 'not-run' | 'no-checks'
/** A requirement's or ADR's status, from what checks it. */
export type VerifiedStatus = 'verified' | 'broken' | 'unverified'

export interface ConditionResult {
  /** The line as written. */
  condition: string
  /** For a test() condition: the test id it names. */
  test?: string
  outcome: ConditionOutcome
  /** For a metric condition: the measurement it was decided by. */
  measurement?: Measurement
  /** Why, when there is more to say: a unit that does not convert, an age. */
  detail?: string
}

export interface EvidenceEntry {
  type: string
  label: string
  status: CheckedStatus | VerifiedStatus
  /** For a scenario or fitness function: each test id and its outcome. */
  tests?: Array<{ id: string; outcome: TestOutcome }>
  /** For a scenario or fitness function: each condition and its outcome. */
  conditions?: ConditionResult[]
  /** For a requirement or ADR: the scenarios or fitness functions behind its status. */
  by?: string[]
  /** For a fitness function measured for each element its ADR constrains:
   *  each such element of the model, with its outcome. */
  elements?: Array<{ id: string; label: string; status: CheckedStatus; conditions: ConditionResult[] }>
  /** For a fitness function of another model (a federation), judged here on
   *  the model's own elements: that model. */
  origin?: string
}

export interface Evidence {
  version: 1
  /** Test cases read from the reports. */
  testCases: number
  /** Measurements read. */
  measurements?: number
  nodes: Record<string, EvidenceEntry>
}

/** Types whose `metrics` property states what checks them. */
export const TESTED_TYPES = ['scenario', 'fitness-fn'] as const

type Props = Record<string, unknown>
/** Where the check's copy of a node keeps the tests the repository's
 *  .radical/radical.json binds to it (ADR Tests are bound outside the model). */
export const BOUND_TESTS = 'boundTests'

/** The nodes with the tests `verifies` binds to each, for the check: its
 *  conditions are its Metrics and those tests. */
export function withBoundTests<T extends C4Node>(nodes: T[], verifies: Array<{ element: string; tests: string[] }> | undefined): T[] {
  if (!verifies?.length) return nodes
  const bound = new Map<string, string[]>()
  // Each test once, however the file writes it.
  for (const v of verifies) bound.set(v.element, rebindTests([...bound.get(v.element) ?? [], ...v.tests], [], []))
  return nodes.map((n) => (bound.has(n.id) ? { ...n, [BOUND_TESTS]: bound.get(n.id) } : n))
}

/** A `test(<id>) passed` for each test the repository binds to a node. */
export const boundConditions = (node: C4Node): Condition[] => {
  const bound = (node as unknown as Props)[BOUND_TESTS]
  return Array.isArray(bound) ? bound.map((id) => parseCondition(`test(${id}) passed`)) : []
}

/** A node's conditions: its Metrics' lines, and a `test(<id>) passed` for
 *  each test bound to it. */
export const conditionsOf = (node: C4Node): Condition[] => [
  ...parseConditions((node as unknown as Props).metrics),
  ...boundConditions(node),
]

/** The tests a node's test() conditions name. Of another model's node only
 *  those this repository binds to it (a consumer contract test): the tests
 *  its Metrics name are its own repository's. */
export const testIdsOf = (node: C4Node): TestId[] =>
  (originOf(node) ? boundConditions(node) : conditionsOf(node)).flatMap((c) => c.kind === 'test' ? [c.id] : [])

const testOutcome = (id: TestId, model: CheckModel): TestOutcome => {
  const { fileSeen, matches } = findTests(id, model.tests ?? [])
  return matches.length ? outcomeOf(matches) : fileSeen ? 'not-found' : 'not-run'
}

/** Each test id of `node` with its outcome in the model's reports. */
export function testOutcomes(node: C4Node, model: CheckModel): Array<{ id: TestId; outcome: TestOutcome }> {
  return testIdsOf(node).map((id) => ({ id, outcome: testOutcome(id, model) }))
}

/** Each condition of `node` with its outcome, from the test reports and the
 *  measurements. A metric condition of an element whose max_age cannot be
 *  read is evaluated without one (metric-invalid reports the max_age). */
export function conditionResults(node: C4Node, model: CheckModel, element?: C4Node): ConditionResult[] {
  const maxAge = parseMaxAge((node as unknown as Props).max_age) ?? undefined
  const now = model.now ?? Date.now()
  return conditionsOf(node).map((c): ConditionResult => {
    if (c.kind === 'invalid') return { condition: c.raw, outcome: 'invalid', detail: c.problem }
    if (c.kind === 'test') return { condition: c.raw, test: c.id.raw, outcome: testOutcome(c.id, model) }
    // For one element: its measurement, which the sensor's run labelled with it.
    const metric = element ? { ...c, labels: { ...c.labels, [ELEMENT_LABEL]: element.id } } : c
    const e = evaluateMetric(metric, model.measurements ?? [], maxAge, now, model.baseline ?? [])
    return { condition: c.raw, outcome: e.outcome, ...(e.measurement ? { measurement: e.measurement } : {}), ...(e.detail ? { detail: e.detail } : {}) }
  })
}

/** Whether a sensor's measurements were read (an empty list too: files
 *  that hold none were read). Recorded reviews are read as
 *  measurements too, but say nothing of the conditions sensors measure
 *  (ADR Not checked is not passed). */
export const sensorsRead = (model: Pick<CheckModel, 'measurements'>): boolean =>
  !!model.measurements && (!model.measurements.length || model.measurements.some((m) => m.metric !== REVIEW_METRIC))

/** The metric conditions of `node` that wait for a measurement: none once a
 *  sensor's were read (one still without a value is a finding of its own),
 *  else every one no review decides. */
export const waitingConditions = (node: C4Node, model: CheckModel): Array<Extract<Condition, { kind: 'metric' }>> =>
  sensorsRead(model) ? [] : conditionsOf(node).filter((c): c is Extract<Condition, { kind: 'metric' }> =>
    c.kind === 'metric' && !latestMeasurement(c, model.measurements ?? []))

/** The outcomes of the tests this repository binds to another model's node. */
const boundResults = (node: C4Node, model: CheckModel): ConditionResult[] =>
  boundConditions(node).map((c): ConditionResult => c.kind === 'test'
    ? { condition: c.raw, test: c.id.raw, outcome: testOutcome(c.id, model) }
    : { condition: c.raw, outcome: 'invalid', ...(c.kind === 'invalid' ? { detail: c.problem } : {}) })

const PASSED = (o: ConditionOutcome): boolean => o === 'passed'
const FAILING = (o: ConditionOutcome): boolean => o === 'failed' || o === 'not-found' || o === 'invalid'

/** An element's status from its conditions' outcomes, combined as its
 *  `combine` says (all when it cannot be read: metric-invalid reports it).
 *  With all, one failing condition fails it, a stale one keeps it from
 *  passing; with any, one passed condition passes it; with at least N, it
 *  fails once too few can still pass. A skipped or unmeasured condition is
 *  not run. */
export function checkedStatus(outcomes: Array<{ outcome: ConditionOutcome }>, combine: Combine = { kind: 'all' }): CheckedStatus {
  if (!outcomes.length) return 'no-checks'
  const list = outcomes.map((o) => o.outcome)
  const passed = list.filter(PASSED).length
  const failing = list.filter(FAILING).length
  const pending = (): CheckedStatus => list.includes('stale') ? 'stale' : 'not-run'
  if (combine.kind === 'any') return passed ? 'passed' : failing === list.length ? 'failed' : pending()
  const need = combine.kind === 'all' ? list.length : Math.min(combine.n, list.length)
  if (passed >= need) return 'passed'
  if (list.length - failing < need) return 'failed'
  return pending()
}

/** The label radical sense run puts on a measurement made for one element. */
export const ELEMENT_LABEL = 'element'

/** The elements a fitness function applies to: those the ADRs it implements
 *  constrain directly. */
export function appliedElements(model: CheckModel, ff: C4Node): C4Node[] {
  const seen = new Set<string>()
  return linkedNodes(model, ff.id, 'implements', 'target', 'adr')
    .flatMap((adr) => linkedNodes(model, adr.id, 'constrains', 'target'))
    .filter((n) => !seen.has(n.id) && !!seen.add(n.id))
}

/** The elements of the model `ff` is judged on one by one: the model's own
 *  elements it applies to, when its sensors measured for each element (a
 *  measurement of one of its metrics carries an element label); else none,
 *  and it is judged once, as a whole. */
export function measuredElements(model: CheckModel, ff: C4Node): C4Node[] {
  if (ff.type !== 'fitness-fn') return []
  const metrics = new Set(conditionsOf(ff).flatMap((c) => (c.kind === 'metric' ? [c.metric] : [])))
  const perElement = (model.measurements ?? []).some((m) => metrics.has(m.metric) && ELEMENT_LABEL in m.labels)
  return perElement ? appliedElements(model, ff).filter((n) => !originOf(n)) : []
}

/** A fitness function's metric conditions judged on one element: on the
 *  measurements its sensors' run labelled with the element. */
export function elementConditions(node: C4Node, model: CheckModel, element: C4Node): ConditionResult[] {
  const metricLines = new Set(conditionsOf(node).flatMap((c) => (c.kind === 'metric' ? [c.raw] : [])))
  return conditionResults(node, model, element).filter((r) => metricLines.has(r.condition))
}

export const combineOf = (node: C4Node): Combine => parseCombine((node as unknown as Props).combine) ?? { kind: 'all' }

/** A fitness function's status from its elements': each must pass. */
function combineElements(statuses: CheckedStatus[]): CheckedStatus {
  if (statuses.includes('failed')) return 'failed'
  if (statuses.every((s) => s === 'passed')) return 'passed'
  return statuses.includes('stale') ? 'stale' : 'not-run'
}

type RelationIndex = { from: ReadonlyMap<string, C4Relation[]>; to: ReadonlyMap<string, C4Relation[]> }
const RELATION_INDEX = new WeakMap<object, Map<string, RelationIndex>>()
const NO_RELATIONS: RelationIndex = { from: new Map(), to: new Map() }

/** The relations of one type by their source and by their target, in the
 *  model's order: built for every type in one pass over a model's relations
 *  (rules that walk them per element stay linear). Read only. */
export function relationsOf(model: Pick<CheckModel, 'relations'>, type: string): RelationIndex {
  let byType = RELATION_INDEX.get(model.relations)
  if (!byType) {
    const built = new Map<string, { from: Map<string, C4Relation[]>; to: Map<string, C4Relation[]> }>()
    for (const r of Object.values(model.relations)) {
      if (r.relationType === undefined) continue
      let index = built.get(r.relationType)
      if (!index) { index = { from: new Map(), to: new Map() }; built.set(r.relationType, index) }
      const from = index.from.get(r.sourceId); if (from) from.push(r); else index.from.set(r.sourceId, [r])
      const to = index.to.get(r.targetId); if (to) to.push(r); else index.to.set(r.targetId, [r])
    }
    byType = built
    RELATION_INDEX.set(model.relations, byType)
  }
  return byType.get(type) ?? NO_RELATIONS
}

/** The nodes of `type` that the relation `relationType` links to `id`, from
 *  their side (`from`: source of the relation). */
export function linkedNodes(model: CheckModel, id: string, relationType: string, end: 'source' | 'target', type?: string): C4Node[] {
  const index = relationsOf(model, relationType)
  return ((end === 'source' ? index.to.get(id) : index.from.get(id)) ?? [])
    .map((r) => model.nodes[end === 'source' ? r.sourceId : r.targetId])
    .filter((n): n is C4Node => !!n && (!type || n.type === type))
}

/** What the reports and measurements say about the model's own scenarios,
 *  fitness functions, requirements and ADRs. Another model's elements (a
 *  federation) count only as a fitness function judged here on the model's
 *  own elements (a standard its ADR makes theirs), and as a scenario or
 *  fitness function this repository binds tests to, judged on those.
 *  `assume`: the kinds of checks to count as passed where nothing ran them
 *  (what the results not read yet could still say: notRun.ts). */
export function computeEvidence(model: CheckModel, assume: ReadonlySet<'tests' | 'measurements'> = new Set()): Evidence {
  const read = (results: ConditionResult[]): ConditionResult[] => !assume.size ? results
    : results.map((r) => r.outcome === 'not-run' && assume.has(r.test ? 'tests' : 'measurements') ? { ...r, outcome: 'passed' as const } : r)
  const nodes: Record<string, EvidenceEntry> = {}
  for (const node of Object.values(model.nodes)) {
    if (!(TESTED_TYPES as readonly string[]).includes(node.type)) continue
    const origin = originOf(node)
    const elements = measuredElements(model, node).map((element) => {
      const conditions = elementConditions(node, model, element)
      return { id: element.id, label: element.label, status: checkedStatus(conditions, combineOf(node)), conditions }
    })
    // Another model's: only the tests this repository binds to it.
    const bound = origin ? read(boundResults(node, model)) : []
    if (origin && !elements.length && !bound.length) continue
    // Measured for each element, its metrics are judged per element and its
    // tests (its own model's, never another's) once; it holds when all do.
    const conditions = origin ? bound
      : elements.length ? read(conditionResults(node, model)).filter((r) => r.test)
        : read(conditionResults(node, model))
    const own = elements.length && conditions.length ? [checkedStatus(conditions)] : []
    nodes[node.id] = {
      type: node.type,
      label: node.label,
      status: elements.length ? combineElements([...own, ...elements.map((e) => e.status)]) : checkedStatus(conditions, origin ? undefined : combineOf(node)),
      tests: testOutcomes(node, model).map((o) => ({ id: o.id.raw, outcome: o.outcome })),
      conditions,
      ...(elements.length ? { elements } : {}),
      ...(origin ? { origin } : {}),
    }
  }
  const verified = (node: C4Node, checkers: C4Node[]): void => {
    const statuses = checkers.map((c) => nodes[c.id]?.status)
    nodes[node.id] = {
      type: node.type,
      label: node.label,
      status: statuses.includes('failed') ? 'broken'
        : statuses.length && statuses.every((s) => s === 'passed') ? 'verified' : 'unverified',
      by: checkers.map((c) => c.id),
    }
  }
  for (const node of Object.values(model.nodes)) {
    if (originOf(node)) continue
    if (node.type === 'requirement') verified(node, linkedNodes(model, node.id, 'verifies', 'source', 'scenario'))
    else if (node.type === 'adr') verified(node, linkedNodes(model, node.id, 'implements', 'source', 'fitness-fn'))
  }
  return { version: 1, testCases: model.tests?.length ?? 0, ...(model.measurements ? { measurements: model.measurements.length } : {}), nodes }
}

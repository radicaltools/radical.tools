// ─── radical check: what was not checked ─────────────────────────────────────
//
// The rules that read test reports or measurements do not run without them,
// and a rule that does not run finds nothing. So that a check that read
// nothing is not a check that passed (ADR Not checked is not passed), it
// says so in a finding of its own: one for the tests the model names, one
// for the metric conditions it states. How severe it is the project's own
// rules say: test-not-run and metric-not-measured, as if each test and
// condition were reported, and the goals that wait for the results.

import type { CheckConfig, RuleSetting } from './index'
import { TESTED_TYPES, computeEvidence, testIdsOf, waitingConditions, type Evidence } from './evidence'
import { REVIEW_METRIC } from './metrics'
import { CHECK_METRICS } from './goals'
import { originOf } from '../model'
import { runsOn, type CheckModel, type CheckSeverity, type RuleFinding } from './rules'

/** A kind of evidence the check reads. */
export type EvidenceKind = 'tests' | 'measurements'

/** The rule that reports checks with no results to read. */
export const NOT_RUN_RULE = {
  id: 'checks-not-run',
  description: '**What the model names as a check had results to read**: test results when scenarios or fitness functions name tests, measurements when they state metric conditions. One finding for each kind that is missing, an error when check.json makes test-not-run (or metric-not-measured) an error or sets a goal that waits for the results. radical check --model-only leaves it out.',
  severity: 'warning' as CheckSeverity,
  dimension: 'tests' as const,
}

/** Each kind of evidence the check was not given and the model names
 *  checks of: the elements that wait, and how many tests or conditions. */
export interface Waiting { kind: EvidenceKind; nodeIds: string[]; checks: number }

/** The metric conditions of a node the check waits for: those no review
 *  decides, while no sensor's measurements were read. */
const waitingMetrics = (model: CheckModel, n: CheckModel['nodes'][string]): ReturnType<typeof waitingConditions> =>
  originOf(n) || !runsOn(n, model.trigger) ? [] : waitingConditions(n, model)

export function waitingChecks(model: CheckModel): Waiting[] {
  const out: Waiting[] = []
  const tested = Object.values(model.nodes).filter((n) => (TESTED_TYPES as readonly string[]).includes(n.type))
  const collect = (kind: EvidenceKind, checksOf: (node: typeof tested[number]) => number): void => {
    const waiting = tested.map((n) => ({ id: n.id, checks: checksOf(n) })).filter((w) => w.checks > 0)
    if (waiting.length) out.push({ kind, nodeIds: waiting.map((w) => w.id), checks: waiting.reduce((n, w) => n + w.checks, 0) })
  }
  if (!model.tests) collect('tests', (n) => testIdsOf(n).length)
  collect('measurements', (n) => waitingMetrics(model, n).length)
  return out
}

/** What the evidence would be with every check of `kinds` passed. */
const assuming = (model: CheckModel, kinds: EvidenceKind[]): Evidence => computeEvidence(model, new Set(kinds))

/** The evidence the goals are judged with beside what was read: with every
 *  check that waits passed. A goal it still misses is missed for good. */
export const bestEvidence = (model: CheckModel, waiting: Waiting[]): Evidence | undefined =>
  waiting.length ? assuming(model, waiting.map((w) => w.kind)) : undefined

/** The goals of check.json that would count more with the results of `kind`. */
function goalsWaiting(model: CheckModel, waiting: Waiting[], kind: EvidenceKind, best: Evidence, goals: string[]): string[] {
  const metrics = CHECK_METRICS.filter((m) => m.tests && goals.includes(m.id))
  if (!metrics.length) return []
  const without = assuming(model, waiting.map((w) => w.kind).filter((k) => k !== kind))
  return metrics.filter((m) => {
    // The tests no scenario names are counted only in the files check.json or radical.json includes.
    if (m.readsTests) return kind === 'tests' && (m.rule !== 'test-unbound' || includesTests(model))
    const ctx = { model, found: [] }
    return (m.measure({ ...ctx, evidence: best })?.count ?? 0) > (m.measure({ ...ctx, evidence: without })?.count ?? 0)
  }).map((m) => m.id)
}

const includesTests = (model: CheckModel): boolean => {
  const setting = model.settings?.['test-unbound']
  return typeof setting === 'object' && !!setting.include?.length
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

/** "2 scenarios and 1 fitness function". */
function named(model: CheckModel, ids: string[]): string {
  const of = (type: string): number => ids.filter((id) => model.nodes[id]?.type === type).length
  return [[of('scenario'), 'scenario'] as const, [of('fitness-fn'), 'fitness function'] as const]
    .filter(([n]) => n > 0).map(([n, word]) => plural(n, word)).join(' and ')
}

/** The commands that give what the elements `ids` wait for. */
function howMeasured(model: CheckModel, ids: string[]): string {
  const reviews = ids.flatMap((id) => waitingMetrics(model, model.nodes[id])).map((c) => c.metric === REVIEW_METRIC)
  return [reviews.includes(false) ? 'radical sense run, then --metrics <files>' : '', reviews.includes(true) ? 'radical sense review for what a person reviews' : ''].filter(Boolean).join('; ')
}

const severityOf = (setting: RuleSetting | undefined): CheckSeverity | 'off' | undefined => typeof setting === 'object' ? setting.severity : setting

/** The findings of NOT_RUN_RULE: one for each kind that waits, and one when
 *  goals read results and the model names no check that could give any.
 *  `own`: the model without the elements of the models it depends on. */
export function notRunFindings(model: CheckModel, own: CheckModel, waiting: Waiting[], best: Evidence | undefined, config: CheckConfig): RuleFinding[] {
  const goals = Object.keys(config.goals ?? {})
  if (!waiting.length) {
    if (model.tests || model.measurements) return []
    const nothing = assuming(own, [])
    const open = CHECK_METRICS.filter((m) => m.tests && !m.readsTests && goals.includes(m.id) && (config.goals![m.id].min > 0) && m.measure({ model: own, found: [], evidence: nothing })).map((m) => m.id)
    return open.length ? [{ code: 'no-checks', severity: 'error', message: `Nothing in the model names a check, so ${open.length === 1 ? 'a goal' : `${open.length} goals`} of check.json cannot be met: ${open.join(', ')}.` }] : []
  }
  return waiting.map(({ kind, nodeIds, checks }): RuleFinding => {
    const setting = config.rules?.[kind === 'tests' ? 'test-not-run' : 'metric-not-measured']
    const max = typeof setting === 'object' ? setting.max ?? 0 : 0
    const held = goalsWaiting(model, waiting, kind, best!, goals)
    const one = nodeIds.length === 1
    const what = kind === 'tests'
      ? `${named(model, nodeIds)} ${one ? 'names' : 'name'} tests, and no test results were read (--report <reports>, or --from-ci)`
      : `${named(model, nodeIds)} ${one ? 'states' : 'state'} measured values, and no measurements were read (${howMeasured(model, nodeIds)})`
    return {
      code: kind,
      severity: held.length || (severityOf(setting) === 'error' && checks > max) ? 'error' : 'warning',
      message: `Not checked: ${what}.${held.length ? ` Goals that wait: ${held.join(', ')}.` : ''}`,
      waiting: nodeIds,
    }
  })
}

/** How many scenarios and fitness functions a result says were not checked. */
export const notCheckedCount = (findings: Array<RuleFinding & { rule: string }>): number =>
  new Set(findings.filter((f) => f.rule === NOT_RUN_RULE.id).flatMap((f) => f.waiting ?? [])).size

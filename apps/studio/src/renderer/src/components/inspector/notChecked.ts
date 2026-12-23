// ─── Inspector: what was not checked ─────────────────────────────────────────
//
// Pure: the scenarios and fitness functions whose checks nothing ran, so
// that the Inspector is green only when what the model names was checked
// (ADR Not checked is not passed). They are no findings to fix, as nothing
// in the model is wrong, and no debt, as nobody took them on: they wait for
// a run, and the Overview gives the command that makes it. Left out are
// those a baseline of check.json allows, those To fix lists already, and
// what runs on another event (a nightly measurement) while there are
// measurements at all.

import { HUB_RULE, NOT_RUN_RULE, type CheckFinding, type CheckResult, type EvidenceKind } from '@radical/common/check'
import type { C4Node } from '@radical/common/c4'
import { runsWithPullRequest, triggerOf } from './attention'

export interface NotChecked {
  /** The elements that wait for test results, and for measurements. */
  tests: string[]
  measurements: string[]
  /** How many elements wait, each once. */
  count: number
}

/** Whether a finding says only that something was not checked: the line of
 *  the Overview says it, not To fix and not Debt. (One that says the model
 *  names no check at all is to fix.) */
export const isNotChecked = (f: Pick<CheckFinding, 'rule' | 'waiting'>): boolean => f.rule === NOT_RUN_RULE.id && !!f.waiting

/** Whether the project's Hub was not read, so open decisions were not checked. */
export const hubNotRead = (check: Pick<CheckResult, 'findings'>): boolean => check.findings.some((f) => f.rule === HUB_RULE.id)

const KINDS: Array<[EvidenceKind, string]> = [['tests', 'test-not-run'], ['measurements', 'metric-not-measured']]

export function notChecked(check: Pick<CheckResult, 'findings' | 'rules' | 'evidence'>, nodes: Record<string, C4Node>): NotChecked {
  const by: Record<EvidenceKind, string[]> = { tests: [], measurements: [] }
  for (const [kind, rule] of KINDS) {
    const missing = check.findings.find((f) => f.rule === NOT_RUN_RULE.id && f.code === kind)
    if (missing) { by[kind] = missing.waiting ?? []; continue }
    const setting = check.rules.find((r) => r.id === rule)
    // A baseline the rule is within was taken on; an error is in To fix.
    if (setting && (setting.severity !== 'warning' || setting.max !== undefined)) continue
    by[kind] = [...new Set(check.findings.filter((f) => f.rule === rule && f.nodeId && f.severity === 'warning'
      && nodes[f.nodeId] && runsWithPullRequest(triggerOf(nodes[f.nodeId]))).map((f) => f.nodeId!))]
  }
  return { ...by, count: new Set([...by.tests, ...by.measurements]).size }
}

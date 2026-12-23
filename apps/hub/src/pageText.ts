// ─── A pack as one page ──────────────────────────────────────────────────────
//
// What the page of a concern pack says (PackPage.tsx), taken from the pack as
// the answers make it: the decision, why, what it costs, and each rule with
// its condition, how it is measured and who checks it.

import { conceptToDiagramData } from './conceptToDiagram'
import { MEASURED_BY } from '@radical/common/concerns'
import type { HubConcept } from '@radical/common/hubFormat'

export interface PageRule {
  id: string
  label: string
  /** What has to hold. */
  rule: string
  /** What radical check judges its numbers by, a condition a line. */
  conditions: string[]
  /** What else has to hold, in words: the test, or a person's word. */
  also: string
  measured: string
  /** Who or what checks it, and how often. */
  checkedBy: string
}

export interface PackPageText {
  decision: string
  because: string
  costs: string
  /** Proposed: a decision with places only the project can fill. */
  proposed: boolean
  rules: PageRule[]
}

const EVENTS: Record<string, string> = {
  'pull-request': 'on every pull request', nightly: 'every night', weekly: 'every week', deploy: 'on every deploy', release: 'on every release',
}

/** "90d" as words. */
function period(every: string): string {
  const [, n, unit] = /^(\d+)([dw])$/.exec(every) ?? []
  if (!n) return every
  const word = unit === 'd' ? 'day' : 'week'
  return n === '1' ? word : `${n} ${word}s`
}

function checkedBy(n: Record<string, unknown>, measured: string): string {
  const conditions = String(n.metrics ?? '')
  const often = n.every ? `every ${period(String(n.every))}` : EVENTS[String(n.trigger)] ?? String(n.trigger ?? '')
  if (n.invocation === 'manual') return `A person, ${often}`
  if (!conditions) return `A test you write, ${often}`
  const by = n.measure ? `Radical's ${String(n.measure)} sensor` : measured.includes('radical sense sarif') ? 'A tool that writes SARIF, or your script' : 'Your script'
  return `${by}, ${often}${/^review\(/m.test(conditions) ? `; and a person, every ${period(String(n.max_age))}` : ''}`
}

/** What has to hold beside the numbers. */
function also(n: Record<string, unknown>): string {
  const lines = String(n.metrics ?? '').split('\n').filter(Boolean)
  if (!lines.length) return 'the test bound to it passes'
  if (!lines.some((l) => l.startsWith('review('))) return ''
  return `${lines.length > 1 ? 'and ' : ''}a person has confirmed it in the last ${period(String(n.max_age ?? n.every)).replace(/^(day|week)$/, '1 $1')}`
}

/** The page's text for a pack's answers (null: every variant at once). */
export function packPage(concept: HubConcept, answers: Record<string, string> | null): PackPageText {
  const nodes = conceptToDiagramData(concept, { answers }).nodes as unknown as Array<Record<string, unknown>>
  const text = (v: unknown): string => (typeof v === 'string' ? v : '')
  const decision = nodes.find((n) => n.type === 'adr')
  return {
    decision: text(decision?.decision),
    because: text(decision?.context),
    costs: text(decision?.consequences),
    proposed: decision?.status === 'proposed',
    rules: nodes.filter((n) => n.type === 'fitness-fn').map((n) => {
      const [rule, measured = ''] = text(n.description).split(`\n\n${MEASURED_BY}`)
      return {
        id: text(n.id), label: text(n.label), rule, measured,
        conditions: text(n.metrics).split('\n').filter((l) => l && !l.startsWith('review(')),
        also: also(n),
        checkedBy: checkedBy(n, measured),
      }
    }),
  }
}

// ─── Concern pack specs ──────────────────────────────────────────────────────
//
// A pack is one best practice: one decision and one to three rules, read on
// one screen. It is written as a spec (packs/<group>/<id>.ts, the default
// export) and built into catalogue/concern/<id>.radical by
// scripts/build-packs.ts: the decision becomes an ADR marked with the
// concern, each rule a fitness function that implements it. `on` says for
// which project profiles (../profile.ts) the pack is on. {{KEY}} in a text is
// filled with an answer. The limits are upper ones (PACK_LIMITS in
// @radical/common/concerns). ADR The Hub holds best practices, switched on
// by a project profile.

import type { HubRadicalDoc, HubSource, TemplateParam } from '@radical/common/hubFormat'
import { MEASURED_BY, type ConcernGroupId } from '@radical/common/concerns'
import type { ScopeAnswerRule, ScopeCondition } from '@radical/common/concernScope'
import { FITNESS_CHARACTERISTICS, FITNESS_TRIGGERS } from '@radical/common/metamodel'
import { parseConditions, parseMeasure } from '@radical/common/check'
import { PROFILE, PROFILE_GROUP } from '../profile'

/** Answers a rule is brought for: every key listed must hold one of its values. */
export type When = Record<string, string[]>

/** One of a pack's questions, at most two: with options, or a value typed
 *  in; one with `blank` instead of a default is an empty place, counted apart. */
export interface QuestionSpec {
  key: string
  /** A word or two, for the wizard's step. */
  title: string
  label: string
  default?: string
  /** What the texts read while the project has not answered; the Hub proposes nothing, and the decision is proposed until then. */
  blank?: string
  /** The empty place may stay empty: the decision is accepted without it. */
  optional?: boolean
  /** What belongs in an empty place, without naming a choice. */
  hint?: string
  /** value, label (fills {{KEY}} in the texts), and when to pick it. */
  options?: Array<{ value: string; label: string; description: string }>
  number?: boolean
}

export interface RuleSpec {
  id: string
  label: string
  when?: When
  /** What has to hold, with its limit, in one sentence or two. */
  rule: string
  /** What is counted and how, in words that fit any stack; a tool only as an example. */
  measured: string
  characteristic: typeof FITNESS_CHARACTERISTICS[number]
  /** The event it is checked on; or `every`, the period a person or a drill comes back after ("90d"). */
  trigger?: typeof FITNESS_TRIGGERS[number]
  every?: string
  /** The condition the number has to meet, where the rule counts something: a
   *  metric whose name means the same in every pack, one condition a line.
   *  The project brings what measures it (ADR Packs name the metric,
   *  repositories measure it). */
  metrics?: string
  /** About behaviour: a test checks it, and the team binds its test, whose name a pack cannot know. */
  tested?: true
  /** Kept by a person, not a sensor: its condition is their review, no older than `every`. */
  manual?: true
  /** The number says less than the rule: a person confirms the rest, and the
   *  rule passes with both. How long that holds ("90d"). */
  confirmed?: string
  /** Several parts together at run time, not one part alone. */
  holistic?: true
  /** The built-in sensor that measures it (PACK_SENSORS) and the conditions
   *  over what it measures; `when`, the answers it can be measured for. */
  sensor?: { name: typeof PACK_SENSORS[number]; metrics: string; when?: When }
}

/** The built-in sensors a pack may name: their metric names are fixed. */
export const PACK_SENSORS = ['github-actions', 'lighthouse'] as const

export interface PackSpec {
  id: string
  name: string
  group: ConcernGroupId
  /** The concern its ADR is marked with, and the older ones it took the place of. */
  concern: string
  formerly?: string[]
  /** Which elements it is about (the model query language), and the end of a relation. */
  trigger: string
  applyTo?: 'source' | 'target'
  /** Why the trigger fires, in a few words, for the check's finding. */
  why: string
  /** The project profiles it is on for: always, or any of the conditions. */
  on: 'always' | ScopeCondition[]
  /** The practice, as the decision says it. */
  practice: string
  /** The pack in a sentence or two, for its card, where the practice is a form to fill in. */
  summary?: string
  /** What people search for when they mean it, in words its texts may not use. */
  words: string[]
  /** Why it is worth it. */
  because: string
  /** What it costs. */
  costs: string
  questions?: QuestionSpec[]
  /** Answers the profile proposes. */
  proposes?: ScopeAnswerRule[]
  rules: RuleSpec[]
  sources: HubSource[]
}

const CADENCE = (r: RuleSpec): Record<string, unknown> =>
  r.every ? { cadence: 'temporal', every: r.every } : { cadence: 'triggered', trigger: r.trigger ?? 'pull-request' }

/** The answers of `rest` that `when` leaves out, so that a rule with a sensor
 *  for some answers comes without one for the others. */
function withoutSensor(spec: PackSpec, when: When): When {
  const [key, values] = Object.entries(when)[0]
  const q = spec.questions?.find((x) => x.key === key)
  return { [key]: (q?.options ?? []).map((o) => o.value).filter((v) => !values.includes(v)) }
}

/** A rule as the document holds it: the answers it comes for, and how it is checked. */
interface RuleForm { id: string; rule: RuleSpec; when?: When; condition: { measure?: string; metrics?: string; max_age?: string } }

/** The forms of a rule: one, or two where a sensor measures it for some answers only. */
function ruleForms(spec: PackSpec, rule: RuleSpec): RuleForm[] {
  const { id, when, metrics, sensor } = rule
  const review = `review(${rule.label}) passed`
  const counted = (lines: string): RuleForm['condition'] => (rule.confirmed ? { metrics: `${lines}\n${review}`, max_age: rule.confirmed } : { metrics: lines })
  if (rule.manual) return [{ id, rule, when, condition: { metrics: review, max_age: rule.every } }]
  if (!sensor) return [{ id, rule, when, condition: metrics ? counted(metrics) : {} }]
  const measured = { measure: sensor.name, ...counted(sensor.metrics) }
  if (!sensor.when) return [{ id, rule, when, condition: measured }]
  return [
    { id, rule, when: { ...when, ...sensor.when }, condition: measured },
    // The same number for the other answers, measured by a sensor of the project's own.
    { id: `${id}-own-sensor`, rule, when: { ...when, ...withoutSensor(spec, sensor.when) }, condition: counted(sensor.metrics) },
  ]
}

/** The .radical document a spec builds. */
export function buildPackDoc(spec: PackSpec): HubRadicalDoc {
  const nodes: Array<Record<string, unknown>> = [{
    id: 'adr', type: 'adr', label: spec.name, x: 0, y: 0,
    concern: spec.concern, status: spec.questions?.some((q) => q.blank && !q.optional) ? 'proposed' : 'accepted', date: '',
    context: spec.because, decision: spec.practice, consequences: spec.costs,
  }]
  const relations: Array<Record<string, unknown>> = []
  for (const { id, rule: r, when, condition } of spec.rules.flatMap((rule) => ruleForms(spec, rule))) {
    nodes.push({
      id, type: 'fitness-fn', label: r.label, x: 300, y: (nodes.length - 1) * 130,
      characteristic: r.characteristic, scope: r.holistic ? 'holistic' : 'atomic', ...CADENCE(r),
      invocation: r.manual ? 'manual' : 'automated',
      ...condition,
      description: `${r.rule}\n\n${MEASURED_BY}${r.measured}`,
      ...(when && Object.keys(when).length ? { hubWhen: when } : {}),
    })
    relations.push({ id: `${id}--implements--adr`, sourceId: id, targetId: 'adr', relationType: 'implements' })
  }
  const templateParams: TemplateParam[] = (spec.questions ?? []).map((q) => ({
    key: q.key, title: q.title, label: q.label, ...(q.blank ? { blank: q.blank, hint: q.hint, ...(q.optional ? { optional: true } : {}) } : { defaultValue: q.default }), ...(q.options ? { options: q.options } : {}), ...(q.number ? { type: 'number' as const } : {}),
  }))
  return {
    hub: {
      id: spec.id, category: 'concern', name: spec.name,
      description: spec.summary ?? spec.practice.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_, key: string) => {
        const q = spec.questions?.find((x) => x.key === key)
        return q?.options?.find((o) => o.value === q.default)?.label ?? q?.default ?? q?.blank ?? ''
      }),
      tags: [], keywords: spec.words, requiredMetamodel: 'c4-ddd-governance-builtin',
      concern: {
        id: spec.concern, ...(spec.formerly ? { formerly: spec.formerly } : {}), trigger: spec.trigger, ...(spec.applyTo ? { applyTo: spec.applyTo } : {}), why: spec.why, group: spec.group,
        scope: { group: PROFILE_GROUP, questions: PROFILE, ...(spec.on === 'always' ? {} : { when: spec.on }) },
        ...(spec.proposes?.length ? { scopeAnswers: spec.proposes } : {}),
      },
      sources: spec.sources,
      templateParams,
    },
    nodes,
    relations,
  }
}

/** A .radical file's text, as the catalogue keeps it. */
export const packFileText = (spec: PackSpec): string => `${JSON.stringify(buildPackDoc(spec), null, 2)}\n`

/** Where a spec's built file goes, relative to the catalogue. */
export const packFile = (spec: Pick<PackSpec, 'id'>): string => `concern/${spec.id}.radical`

/** The conditions over what a rule counts. */
export const conditionLines = (r: RuleSpec): string => r.sensor?.metrics ?? r.metrics ?? ''

/** What a spec has wrong that its document does not show: a sensor a pack
 *  cannot know, or conditions radical check cannot read. */
export const specProblems = (spec: PackSpec): string[] =>
  spec.rules.flatMap((r) => [...ruleProblems(r), ...checkProblems(r), ...conditionProblems(r)].map((problem) => `rule "${r.id}"${problem}`))

/** A characteristic, event or period that is none. */
function ruleProblems(r: RuleSpec): string[] {
  const errors: string[] = []
  if (!FITNESS_CHARACTERISTICS.includes(r.characteristic)) errors.push(`: characteristic "${r.characteristic}" is not one of ${FITNESS_CHARACTERISTICS.join(', ')}`)
  if (r.trigger && !FITNESS_TRIGGERS.includes(r.trigger)) errors.push(`: trigger "${r.trigger}" is not one of ${FITNESS_TRIGGERS.join(', ')}`)
  if (r.every && !/^\d+[dw]$/.test(r.every)) errors.push(`: every "${r.every}" is no period (as in "90d")`)
  if (r.confirmed && !/^\d+[dw]$/.test(r.confirmed)) errors.push(`: confirmed "${r.confirmed}" is no period (as in "90d")`)
  if (r.manual && !r.every) errors.push(' is kept by a person but does not say how often (every)')
  return errors
}

/** Not checked in one way, or in one a pack cannot know. */
function checkProblems(r: RuleSpec): string[] {
  const errors: string[] = []
  const ways = [r.metrics, r.tested, r.manual, r.sensor].filter(Boolean).length
  if (ways !== 1) errors.push(` says ${ways ? 'more than one way' : 'no way'} it is checked: one of metrics (it counts something), sensor, tested or manual`)
  if (r.confirmed && !r.metrics && !r.sensor) errors.push(' is confirmed by a person beside a number, but counts nothing')
  if (r.sensor && !parseMeasure(r.sensor.name).every((m) => (PACK_SENSORS as readonly string[]).includes(m.sensor))) {
    errors.push(` measures with ${r.sensor.name}: a pack names only the built-in sensors whose metrics it knows (${PACK_SENSORS.join(', ')})`)
  }
  return errors
}

/** Conditions radical check cannot read, filled with a number as the answers will fill them. */
const conditionProblems = (r: RuleSpec): string[] =>
  parseConditions(conditionLines(r).replace(/\{\{[A-Z0-9_]+\}\}/g, '1')).flatMap((c) =>
    c.kind === 'invalid' ? [`: metrics line "${c.raw}": ${c.problem}`]
      : c.kind === 'test' ? [`: metrics line "${c.raw}" names a test, which a pack cannot know`] : [])

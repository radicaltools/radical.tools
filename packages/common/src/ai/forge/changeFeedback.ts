// ─── What a change did to the model's check ─────────────────────────────────
// After each change (a round of tool calls in Studio, a write over MCP) the
// AI hears what radical check finds now that it did not before, and what it
// no longer finds. During a Forge run the new findings are told apart: those
// a later stage fills (a requirement satisfies nothing until C4 draws what
// satisfies it), those the stage being generated is to fill before it ends,
// and the rest, to fix now: most likely a mistake of the change (the user,
// 2026-11-30: "every change, not only in the review, should give the agent
// feedback on how it affects the model ... sometimes it is fine, as later
// stages are needed, e.g. satisfies, but sometimes it is the agent's error").

import { CHECK_RULES_AFTER } from './refinements'
import { ruleBehind } from './modelCheck'
import { FORGE_STAGES, type ForgeStageId } from './prompts'

/** A finding as the feedback reads it. */
export interface FeedbackFinding {
  rule: string
  message: string
  nodeId?: string
  relationId?: string
  /** A goal's metric, for the rule behind it (ruleBehind). */
  code?: string
  /** An error fails the check; a warning does not (none given: an error). */
  severity?: string
}

/** The stage of a Forge run that fills a rule's findings: those of
 *  CHECK_RULES_AFTER, and the rules whose findings a stage's own elements
 *  settle. */
const STAGE_OF_RULE: Record<string, ForgeStageId> = {
  ...Object.fromEntries(Object.entries(CHECK_RULES_AFTER).flatMap(([stage, rules]) => (rules ?? []).map((rule) => [rule, stage]))),
  'derives-quote-missing': 'requirements',
  'requirement-value-unquoted': 'requirements',
  'need-answer-unquoted': 'requirements',
  'fitness-fn-unclassified': 'fitness',
  'adr-without-fitness-fn': 'fitness',
  'scenario-without-metrics': 'scenarios',
  'scenario-value-missing': 'scenarios',
  'example-not-in-scenario': 'scenarios',
  'concern-unbound': 'c4',
}

/** The stage that fills a rule's findings, if a stage does. */
export const stageOfRule = (rule: string): ForgeStageId | undefined => STAGE_OF_RULE[rule]

/** Where a finding is: its rule and element or relation, a goal's metric, or
 *  its words when it is about the whole model. A finding whose words change
 *  (a count, a value) at the same place is not new: a goal's percent moved
 *  with every write, and the goal was told as brought in each time. */
const placeOf = (f: FeedbackFinding): string => f.nodeId || f.relationId
  ? `${f.rule}|${f.nodeId ?? ''}|${f.relationId ?? ''}`
  : f.code ? `${f.rule}|${f.code}` : `${f.rule}|${f.message}`

/** A Forge run's stages: the one being generated, and those done. */
export interface FeedbackStages {
  current?: ForgeStageId
  done: readonly ForgeStageId[]
}

export interface ChangeFeedback {
  /** New, and nothing later in the run fills them: to fix now. */
  now: FeedbackFinding[]
  /** New, of a rule the stage being generated fills before it ends. */
  thisStage: FeedbackFinding[]
  /** New, of a rule a later stage fills: fine for now. */
  later: Array<FeedbackFinding & { stage: ForgeStageId }>
  /** How many findings the change took away. */
  gone: number
}

const isError = (f: FeedbackFinding): boolean => (f.severity ?? 'error') === 'error'

/** What a change did: the errors `after` has at a place where `before` had
 *  no finding at all, told apart by the stages of the run (no run: all are
 *  to fix), and how many places `before` had an error at that `after` has
 *  no finding at. Give both every finding, warnings too: a goal or baseline
 *  turns a rule's warnings into errors all at once (one requirement more
 *  without a scenario put coverage below its goal, and 56 requirements the
 *  change never touched were told as brought in); that the goal is no
 *  longer met is a finding of its own, at a place of its own. */
export function changeFeedback(before: readonly FeedbackFinding[], after: readonly FeedbackFinding[], stages?: FeedbackStages): ChangeFeedback {
  const had = new Set(before.map(placeOf))
  const has = new Set(after.map(placeOf))
  const seen = new Set<string>()
  const order = FORGE_STAGES.map((s) => s.id)
  const at = (stage: ForgeStageId): number => order.indexOf(stage)
  const gone = new Set(before.filter(isError).map(placeOf).filter((p) => !has.has(p))).size
  const out: ChangeFeedback = { now: [], thisStage: [], later: [], gone }
  for (const f of after) {
    const place = placeOf(f)
    if (!isError(f) || had.has(place) || seen.has(place)) continue
    seen.add(place)
    // A goal is filled when the rule its metric counts is: "Requirements
    // satisfied" by the C4 stage, not by the change that added a requirement.
    const stage = stages ? stageOfRule(ruleBehind(f)) : undefined
    if (stage && stages?.current === stage) out.thisStage.push(f)
    else if (stage && stages && !stages.done.includes(stage) && (!stages.current || at(stage) > at(stages.current))) out.later.push({ ...f, stage })
    else out.now.push(f)
  }
  return out
}

/** At most this many findings are listed in a group. */
export const FEEDBACK_LIMIT = 8

const line = (f: FeedbackFinding): string => `  - ${f.message} (rule ${f.rule}${f.nodeId ? `, element ${f.nodeId}` : f.relationId ? `, relation ${f.relationId}` : ''})`
const lines = (fs: readonly FeedbackFinding[], limit: number): string[] => [
  ...fs.slice(0, limit).map(line),
  ...(fs.length > limit ? [`  - … and ${fs.length - limit} more`] : []),
]
const stageTitle = (id: ForgeStageId): string => FORGE_STAGES.find((s) => s.id === id)?.title ?? id

/** The feedback in a line or a few, for an agent's context, which a whole
 *  Forge run fills (live run, 2026-11-30: the agent's context ran out
 *  mid-run): what is to fix now, up to `limit`; what this stage and later
 *  ones fill, counted, with one example of this stage's; nothing when the
 *  change brought nothing in. */
export function formatChangeFeedbackBrief(fb: ChangeFeedback, inRun: boolean, limit = 3): string | null {
  const added = fb.now.length + fb.thisStage.length + fb.later.length
  if (!added) return null
  const out = [`radical check after this change: ${added} new finding${added === 1 ? '' : 's'}${fb.gone ? `, ${fb.gone} gone` : ''}.`]
  if (fb.now.length) {
    out.push(inRun ? 'To fix now (nothing later in the run fills it; most likely your change):' : 'New (fix before you finish):')
    out.push(...lines(fb.now, limit))
  }
  const counts = [
    fb.thisStage.length ? `${fb.thisStage.length} for this stage to fill (e.g. ${fb.thisStage[0].message.replace(/\.$/, '')})` : '',
    fb.later.length ? `${fb.later.length} a later stage fills (fine for now)` : '',
  ].filter(Boolean)
  if (counts.length) out.push(`${counts.join('; ')}.`)
  return out.join('\n')
}

/** The feedback as the AI reads it after its change; null when the change
 *  neither brought in nor took away a finding. `inRun`: during a Forge run
 *  (the groups of its stages), else what is new is to fix before finishing. */
export function formatChangeFeedback(fb: ChangeFeedback, inRun: boolean, limit = FEEDBACK_LIMIT): string | null {
  const added = fb.now.length + fb.thisStage.length + fb.later.length
  if (!added && !fb.gone) return null
  const out = [`radical check after this change: ${added} new finding${added === 1 ? '' : 's'}${fb.gone ? `, ${fb.gone} gone` : ''}.`]
  if (fb.now.length) {
    out.push(inRun
      ? `To fix now: nothing later in the run fills ${fb.now.length === 1 ? 'it' : 'them'}, so most likely your change is wrong (correct it, or undo the part that brought ${fb.now.length === 1 ? 'it' : 'them'} in):`
      : 'New (fine while you are still building; fix them before you finish):')
    out.push(...lines(fb.now, limit))
  }
  if (fb.thisStage.length) {
    out.push('For this stage to fill before it ends:', ...lines(fb.thisStage, limit))
  }
  if (fb.later.length) {
    const byStage = new Map<ForgeStageId, number>()
    for (const f of fb.later) byStage.set(f.stage, (byStage.get(f.stage) ?? 0) + 1)
    out.push(`Fine for now, a later stage fills them: ${[...byStage].map(([stage, n]) => `${n} for ${stageTitle(stage)}`).join(', ')}.`)
  }
  return out.join('\n')
}

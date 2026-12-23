// ─── A Forge run and the model's check.json ──────────────────────────────────
// After a run the model should pass its check (the user, 2026-11-28: "after
// Forge the model should be clean … the model and not the implementation …
// it should go by the check.json in the project"). The check is radical
// check's (checkModel) with the model's check.json: its rules, baselines and
// goals. What reads the implementation is left out: the rules and goals of
// the implementation's dimensions (test results, measurements) and the
// model's rules that wait for the code (the tests bound to a scenario, the
// repository's files). What fails is fixed, not only shown (the user: "I
// meant that you fix them"): Studio gives it to the AI in rounds after the
// Review stage; over MCP the agent gets it from forge_complete_stage of
// Review and forge_finish, to fix the same way. An open concern of the Hub's
// packs is asked about in the Review stage (concerns.ts); one still open
// after it is settled here when the project profile switches its pack on or
// the description calls for it (settle_concern takes the words of the
// description that ask for it, and refuses words the description does not
// have); the others are the person's to decide (Settle → or Not needed on
// the card) and do not fail the run.

import { CHECK_DIMENSIONS, CHECK_METRICS, CHECK_RULES, FOLDER_RULES, GOAL_RULE, HUB_RULE, ADOPT_RULE, checkModel, onlyProfile, strictCheckConfig, type CheckConfig, type CheckFinding, type CheckOptions, type CheckResult } from '../../check'
import type { DiagramData } from '../../c4'
import type { ToolDef } from '../tools'
import type { ConcernPack } from '../../concerns'
import { concernQuestionLines, NOT_NEEDED_LABEL } from './concerns'
import { packInScope } from './hubCheck'
import type { ScopeAnswers } from '../../concernScope'

/** Rules of the model's dimensions that wait for the code: the
 *  repository's files are the implementation's. (A scenario's or fitness
 *  function's check, tests or measured values, is an implementation
 *  dimension's rule itself since 2026-11-29.) */
export const FORGE_CHECK_WAITS_FOR_CODE: ReadonlySet<string> = new Set([
  'repository-mapping',
  'repository-settings-in-model',
  'description-path-missing',
  ADOPT_RULE.id,
])

/** Rules whose findings are settled by importing a Hub pack, not by editing
 *  the model: a concern is settled by an accepted ADR marked with it, which
 *  the pack brings (settle_concern in Studio, forge_import_hub_concept over
 *  MCP). The AI settles one only when the description calls for it; the
 *  others are the person's to decide, and do not fail the run. */
export const FORGE_CHECK_PERSON_SETTLES: ReadonlySet<string> = new Set(['concern-unaddressed'])

const MODEL_DIMENSIONS = new Set<string>(CHECK_DIMENSIONS.filter((d) => d.perspective === 'model').map((d) => d.id))
const DIMENSION_OF = new Map<string, string>([...CHECK_RULES, ...FOLDER_RULES].map((r) => [r.id, r.dimension]))
const METRIC_OF = new Map(CHECK_METRICS.map((m) => [m.id, m]))

/** Whether `finding` is about the model, as a Forge run is to leave it. */
export function isModelFinding(finding: Pick<CheckFinding, 'rule' | 'code'>): boolean {
  if (finding.rule === GOAL_RULE.id) {
    const metric = finding.code ? METRIC_OF.get(finding.code) : undefined
    return !!metric && !metric.tests && MODEL_DIMENSIONS.has(metric.dimension) && !(metric.rule && FORGE_CHECK_WAITS_FOR_CODE.has(metric.rule))
  }
  if (FORGE_CHECK_WAITS_FOR_CODE.has(finding.rule)) return false
  const dimension = DIMENSION_OF.get(finding.rule)
  return !!dimension && MODEL_DIMENSIONS.has(dimension)
}

/** The rule a finding is about: a goal's, the rule its metric counts (a
 *  goal of "Elements the metamodel allows" is about the metamodel's issues),
 *  so that what says a rule's findings apart leaves its goal out too. */
export function ruleBehind(finding: Pick<CheckFinding, 'rule' | 'code'>): string {
  if (finding.rule !== GOAL_RULE.id) return finding.rule
  return (finding.code ? METRIC_OF.get(finding.code)?.rule : undefined) ?? finding.rule
}

export interface ForgeCheck {
  /** Which config it ran with: the model's check.json, or the strict gate
   *  of a new model when it has none. */
  gate: 'check.json' | 'strict'
  /** Errors about the model, for the AI to fix. */
  toFix: CheckFinding[]
  /** Every finding about the model, warnings too, the open concerns left
   *  out: what a change is told against (changeFeedback), since a goal or
   *  baseline turns a rule's warnings into errors all at once. */
  found: CheckFinding[]
  /** Errors about the model a Hub pack settles (the open concerns): the AI
   *  settles those the description calls for, the rest are the person's. */
  toSettle: CheckFinding[]
  /** Whether the model passes its check, the implementation and the open
   *  concerns (the person's to decide) left out. */
  passes: boolean
  /** The project's Hub was not read, so open decisions were not checked: why. */
  hubNotRead?: string
}

/** What the model fails of its check, the implementation left out. */
export function forgeCheckOf(result: CheckResult, gate: ForgeCheck['gate']): ForgeCheck {
  const found = result.findings.filter((f) => isModelFinding(f) && !FORGE_CHECK_PERSON_SETTLES.has(f.rule))
  const failing = result.findings.filter((f) => f.severity === 'error' && isModelFinding(f))
  const toSettle = failing.filter((f) => FORGE_CHECK_PERSON_SETTLES.has(f.rule))
  const toFix = failing.filter((f) => !FORGE_CHECK_PERSON_SETTLES.has(f.rule))
  const hubNotRead = result.findings.find((f) => f.rule === HUB_RULE.id)?.message
  return { gate, toFix, found, toSettle, passes: toFix.length === 0, ...(hubNotRead ? { hubNotRead } : {}) }
}

/** Checks `data` with `config` (null, or one with a project profile alone:
 *  the model has no gate yet, so the strict one) for a Forge run. Test results and measurements are not
 *  given: they are the implementation's. */
export function forgeModelCheck(
  data: DiagramData,
  config: CheckConfig | null,
  options: Pick<CheckOptions, 'concerns' | 'hub' | 'repository' | 'baseNodes'> = {},
): ForgeCheck {
  const none = !config || onlyProfile(config)
  return forgeCheckOf(checkModel(data, none ? { ...strictCheckConfig(), ...config } : config, options), none ? 'strict' : 'check.json')
}

/** The tool a round of the check settles a concern with, in Studio. */
export const SETTLE_CONCERN = 'settle_concern'
export const SETTLE_CONCERN_TOOL: ToolDef = {
  name: SETTLE_CONCERN,
  description: 'Settle an open concern of a Hub concern pack (a concern-unaddressed finding): imports the pack whole, its decision and fitness functions with the answers given, bound to the elements given (by default those the concern applies to). A concern whose pack the project profile switches on is settled as it is; any other only when the description asks for what it covers, quoting its words. Answer each question from the description; where it says nothing, leave the question out and its default is taken. A question without a default is the person\'s own choice: never answer it with one of yours.',
  inputSchema: {
    type: 'object',
    properties: {
      packId: { type: 'string', description: 'The pack\'s id (the code of the finding, concern-…)' },
      quote: { type: 'string', description: 'The words of the description, as written, that call for this concern (not needed for a pack the project profile switches on)' },
      answers: { type: 'object', additionalProperties: { type: 'string' }, description: 'By question key, the value of the option picked' },
      bindTo: { type: 'array', items: { type: 'string' }, description: 'The elements the decision constrains; by default those the concern applies to' },
    },
    required: ['packId'],
    additionalProperties: false,
  },
}

/** At most this many findings are listed in a prompt of the check's round. */
export const FORGE_CHECK_LIMIT = 40

const where = (f: CheckFinding): string => f.nodeId ? ` (node ${f.nodeId})` : f.relationId ? ` (relation ${f.relationId})` : ''
const gateName = (gate: ForgeCheck['gate']): string => gate === 'check.json' ? 'the model\'s check.json' : 'the strict gate of a new model (it has no check.json)'

/** The findings a prompt or a report lists: those about what the run made
 *  first, then by rule. */
export function orderForgeFindings(findings: CheckFinding[], made: ReadonlySet<string> = new Set()): CheckFinding[] {
  const mine = (f: CheckFinding) => (f.nodeId && made.has(f.nodeId)) || (f.relationId && made.has(f.relationId)) ? 0 : 1
  return findings.map((f, i) => ({ f, i })).sort((a, b) => mine(a.f) - mine(b.f) || a.i - b.i).map(({ f }) => f)
}

/** One line a finding is listed with. */
export function formatForgeFinding(f: CheckFinding): string {
  return `${f.key}${f.code && f.key !== `${f.rule}/${f.code}` ? ` [${f.code}]` : ''}: ${f.message}${where(f)}`
}

/** The task of a round of the check: what fails, rule by rule. */
export function buildCheckFixPrompt(check: ForgeCheck, made: ReadonlySet<string> = new Set(), limit = FORGE_CHECK_LIMIT, packs: ConcernPack[] = [], scope: Record<string, ScopeAnswers> = {}): string {
  const listed = orderForgeFindings(check.toFix, made).slice(0, limit)
  const lines = listed.map((f) => `- ${formatForgeFinding(f)}`)
  if (check.toFix.length > limit) lines.push(`- … and ${check.toFix.length - limit} more`)
  const total = check.toFix.length
  const open = packs.filter((p) => check.toSettle.some((f) => f.code === p.id))
  const fitting = open.filter((p) => packInScope(p, scope))
  return [
    total
      ? `Radical Forge is done, but the model fails ${gateName(check.gate)} on ${total} finding${total === 1 ? '' : 's'} (radical check, the implementation left out). Fix every one, so the model passes:`
      : `Radical Forge is done, and the model passes ${gateName(check.gate)} but for the open concerns below (radical check, the implementation left out).`,
    ...lines,
    ...(check.toSettle.length ? [
      '',
      `Open concerns of the Hub's packs (${check.toSettle.length}). Settle with ${SETTLE_CONCERN} those the project profile switches on: ${fitting.length ? fitting.map((p) => p.id).join(', ') : 'none'}; and any other only when the description calls for what it covers (with the quote of the description's words that ask for it): the pack's id, its answers taken from the description (leave out a question it says nothing about: its default is taken) and bindTo the elements the finding names. Leave the others alone: they are the person's to decide.`,
      ...check.toSettle.slice(0, limit).map((f) => `- ${formatForgeFinding(f)}`),
      ...concernQuestionLines(open),
    ] : []),
    '',
    'Fix the findings in this round of tool calls: add what is missing (a satisfies relation, a scenario that verifies a requirement, a field, a fitness function for an accepted ADR, the quote of a derives relation in the words of the need), correct what is wrong. A finding of a rule with a baseline ("at most N") goes once its rule has no more findings than that. Delete nothing the person made, never change the text of a need, and leave alone what is not on this list. Then answer in one sentence what you fixed.',
  ].join('\n')
}

/** What a report says of the check: whether the model passes, and what
 *  still fails (MCP's forge_complete_stage of Review and forge_finish). */
export function formatForgeCheck(check: ForgeCheck, limit = FORGE_CHECK_LIMIT, packs: ConcernPack[] = [], scope: Record<string, ScopeAnswers> = {}): string[] {
  const notRead = check.hubNotRead ? [`${check.hubNotRead} Tell the person.`] : []
  const fitting = packs.filter((p) => check.toSettle.some((f) => f.code === p.id) && packInScope(p, scope))
  const concerns = (): string[] => check.toSettle.length ? [
    `${check.toSettle.length} open concern${check.toSettle.length === 1 ? '' : 's'} of the Hub's packs: ask the person about them as in the Review stage, checked those the description calls for and those the project profile switches on (${fitting.length ? fitting.map((p) => p.id).join(', ') : 'none'}); settle each one kept with forge_import_hub_concept (its conceptId, the answers given or proposed, the defaults where nothing says, and bindTo the elements the finding names) and record those left out as not needed, all in the one accepted ADR labelled "${NOT_NEEDED_LABEL}" (concern: their concern ids, comma-separated; concern_outcome "not-needed"; constraining those elements; added to it when the model has it already); they do not fail the run:`,
    ...check.toSettle.slice(0, limit).map((f) => `- ${formatForgeFinding(f)}`),
  ] : []
  if (check.passes) return [`The model passes ${gateName(check.gate)} (radical check, the implementation left out${check.toSettle.length ? ', the open concerns the person\'s to decide' : ''}).`, ...notRead, ...concerns()]
  const lines: string[] = [`The model does not pass ${gateName(check.gate)} yet (radical check, the implementation left out):`]
  if (check.toFix.length) {
    lines.push(`${check.toFix.length} finding${check.toFix.length === 1 ? '' : 's'} to fix:`, ...check.toFix.slice(0, limit).map((f) => `- ${formatForgeFinding(f)}`))
    if (check.toFix.length > limit) lines.push(`- … and ${check.toFix.length - limit} more`)
  }
  lines.push(...notRead, ...concerns())
  lines.push('Fix every finding, call get_issues, then forge_finish again: the run ends with a model that passes its check.')
  return lines
}

/** What a round of the check may not do: clear the model, delete what the
 *  person made (anything the run did not add), or change the words of a
 *  need. Null when the call may run. */
export function forgeCheckGuard(
  name: string,
  rawInput: unknown,
  resolveId: (id: string) => string,
  made: ReadonlySet<string>,
  typeOf: (id: string) => string | undefined,
): string | null {
  const input = (rawInput ?? {}) as Record<string, unknown>
  const id = typeof input.id === 'string' ? resolveId(input.id) : undefined
  switch (name) {
    case 'reset_diagram':
      return 'reset_diagram: a round of the check never clears the model.'
    case 'create_view':
    case 'delete_view':
      return `${name}: Radical Forge makes and keeps the views of a run itself; a round of the check makes no view and deletes none.`
    case 'update_view':
      return ['kind', 'pipeline', 'viewpoint'].some((key) => key in input)
        ? 'update_view: Radical Forge makes and keeps the views of a run itself; a round of the check changes no view\'s kind, filter or viewpoint.'
        : null
    case 'delete_node':
    case 'delete_relation':
      return id && !made.has(id) ? `${name}: ${id} was not made by this Forge run; a round of the check deletes nothing the person made.` : null
    case 'update_node': {
      const properties = (input.properties ?? {}) as Record<string, unknown>
      return id && typeOf(id) === 'need' && ('description' in input || 'label' in input || 'description' in properties)
        ? 'update_node: the words of a need are the person\'s; a round of the check never changes them. Quote them as they are.'
        : null
    }
    default:
      return null
  }
}

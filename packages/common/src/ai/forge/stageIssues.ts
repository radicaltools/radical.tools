// ─── The issues a Forge stage brought in ─────────────────────────────────────
// After a stage, the model is validated as get_issues does (validateModel),
// and what was not wrong before the stage is given back to the AI to fix:
// Studio runs a round of fixes on its own; over MCP the procedure has the
// agent call get_issues and fix what the stage broke.

import type { C4Node, C4Relation } from '../../c4'
import { validateModel, type Issue, type Metamodel } from '../../metamodel'
import { CHECK_RULES, wordFindings } from '../../check/rules'

/** At most this many issues are listed in a fix prompt. */
export const STAGE_ISSUE_LIMIT = 30

const keyOf = (issue: Issue): string => `${issue.id}|${issue.message}|${issue.nodeId ?? ''}|${issue.relationId ?? ''}`

/** The issues the model has now that it did not have before the stage. */
export function stageIssues(
  before: { nodes: Record<string, C4Node>; relations: Record<string, C4Relation> },
  nodes: Record<string, C4Node>,
  relations: Record<string, C4Relation>,
  metamodel: Metamodel | undefined,
): Issue[] {
  if (!metamodel) return []
  const had = new Set(validateModel(before.nodes, before.relations, metamodel).map(keyOf))
  return validateModel(nodes, relations, metamodel).filter((issue) => !had.has(keyOf(issue)))
}

/** One line of an issue, as get_issues writes it. */
export function formatStageIssue(issue: Issue): string {
  return `${issue.severity}: ${issue.message}${issue.nodeId ? ` (node ${issue.nodeId})` : issue.relationId ? ` (relation ${issue.relationId})` : ''}`
}

/** The task of a stage's round of fixes: the issues it brought in. */
export function buildStageFixPrompt(stageTitle: string, issues: Issue[], limit = STAGE_ISSUE_LIMIT): string {
  const lines = issues.slice(0, limit).map((issue) => `- ${formatStageIssue(issue)}`)
  if (issues.length > limit) lines.push(`- … and ${issues.length - limit} more`)
  return [
    `The "${stageTitle}" stage of Radical Forge is done, but it left the model with ${issues.length} issue${issues.length === 1 ? '' : 's'} it did not have before:`,
    ...lines,
    '',
    'Fix them in one round of tool calls (add, change or remove what this stage made; an earlier stage\'s element you may only propose to change, with propose_refinement), then answer in one sentence what you fixed. Leave alone what is not on this list.',
  ].join('\n')
}

/** The stages whose output the person's words hold: requirements quote the
 *  need, scenarios hold its values and examples. */
export const WORD_STAGES: ReadonlySet<string> = new Set(['requirements', 'scenarios'])

/** What the stage brought in against the person's words, as radical check
 *  reads them (and MCP's review_requirements shows them): a requirement that
 *  quotes nothing of its need, a quote the need does not hold, a value lost
 *  or changed on the way. Only findings the model before the stage had not. */
export function stageWordIssues(
  before: { nodes: Record<string, C4Node>; relations: Record<string, C4Relation> },
  nodes: Record<string, C4Node>,
  relations: Record<string, C4Relation>,
  metamodel: Metamodel | undefined,
): Issue[] {
  if (!metamodel?.nodeTypes.need || !metamodel.nodeTypes.requirement) return []
  const missing = CHECK_RULES.find((r) => r.id === 'derives-quote-missing')
  const all = (n: Record<string, C4Node>, r: Record<string, C4Relation>): Issue[] => {
    const model = { nodes: n, relations: r, metamodel }
    return [
      ...wordFindings(model),
      ...(missing ? missing.run(model).map((f) => ({ rule: missing.id, severity: 'warning' as const, message: f.message, nodeId: f.nodeId, relationId: f.relationId })) : []),
    ].map((f) => ({ id: f.rule, severity: f.severity === 'error' ? 'error' : 'warning', message: f.message, ...(f.nodeId ? { nodeId: f.nodeId } : {}), ...(f.relationId ? { relationId: f.relationId } : {}) }) as Issue)
  }
  const had = new Set(all(before.nodes, before.relations).map(keyOf))
  return all(nodes, relations).filter((issue) => !had.has(keyOf(issue)))
}

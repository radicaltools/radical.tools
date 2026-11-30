// ─── The scope of a concern group ───────────────────────────────────────────
// Each of the Hub's concern groups asks a few plain questions of its own
// (SDLC: is it software for one's own use, a company's tool or a product for
// customers?) whose answers decide, by the group's rules, which of its packs
// a system needs to consider at all. The group's spec in the catalogue
// (packages/hub-catalogue/packs/<group>/_scope.ts) holds the questions and a
// rule for each of its packs; the build copies both into every pack's
// concern (`scope`), so whoever reads the packs reads the rules. Radical
// Forge's Review stage asks the questions of the groups whose packs the model
// raises, the AI proposing the answers the description gives, and checks the
// packs the rules pick, with those the description calls for. The user,
// 2026-11-29: "each category in the Hub has a dedicated series of questions,
// so as only to choose which concerns of that category need considering at
// all … the category itself, at the Hub's level, chooses which come in".
// ADR Each concern group scopes its packs.

import type { TemplateParam } from './hubFormat'

/** One of a group's scope questions. */
export interface ScopeQuestion {
  key: string
  label: string
  options: Array<{ value: string; label: string; description: string }>
  /** The answer when nothing says otherwise: the smaller, simpler system. */
  default: string
  /** Why the group asks it, for the person and the AI. */
  hint?: string
}

/** A condition on a group's answers: every key named must have one of the
 *  answers listed (AND). */
export type ScopeCondition = Record<string, string[]>

/** What a pack carries of its group's scope: the group's questions, and the
 *  pack's rule. `when` absent: every system; []: none, only a description
 *  that calls for it brings it in; otherwise any condition (OR). */
export interface ConcernScope {
  group: string
  questions: ScopeQuestion[]
  when?: ScopeCondition[]
}

/** Answers to some of a pack's own questions, for the scope answers a
 *  condition picks. */
export interface ScopeAnswerRule { when: ScopeCondition; answers: Record<string, string> }

/** A group's answers, by question key (option values). */
export type ScopeAnswers = Record<string, string>

/** The answers with each question left unanswered at its default. */
export const fullScopeAnswers = (questions: ScopeQuestion[], answers: ScopeAnswers | undefined): ScopeAnswers =>
  Object.fromEntries(questions.map((q) => [q.key, answers?.[q.key] ?? q.default]))

const holds = (condition: ScopeCondition, answers: ScopeAnswers): boolean =>
  Object.entries(condition).every(([key, values]) => values.includes(answers[key]))

/** Whether a pack is in scope for its group's answers (its scope's
 *  questions at their defaults where unanswered). A pack with no scope is. */
export function inScope(scope: ConcernScope | undefined, answers: ScopeAnswers | undefined): boolean {
  if (!scope?.when) return true
  const full = fullScopeAnswers(scope.questions, answers)
  return scope.when.some((c) => holds(c, full))
}

/** The pack answers the scope answers propose: of each rule that holds, in
 *  order, the answers not yet set. */
export function scopeAnswersFor(rules: ScopeAnswerRule[] | undefined, questions: ScopeQuestion[] | undefined, answers: ScopeAnswers | undefined): Record<string, string> {
  if (!rules?.length || !questions) return {}
  const full = fullScopeAnswers(questions, answers)
  const out: Record<string, string> = {}
  for (const r of rules) if (holds(r.when, full)) for (const [k, v] of Object.entries(r.answers)) if (!(k in out)) out[k] = v
  return out
}

/** What is wrong with a pack's scope: no question, a question without
 *  options or default, a condition on a key the group does not ask or with
 *  an answer none of its options has, a pack answer to a question the pack
 *  does not ask. */
export function scopeProblems(scope: ConcernScope | undefined, rules: ScopeAnswerRule[] | undefined, params: TemplateParam[] | undefined): string[] {
  if (!scope) return ['hub.concern.scope is missing: the group\'s scope questions and the pack\'s rule']
  const errors: string[] = []
  if (!scope.questions.length) errors.push('hub.concern.scope asks no question')
  for (const q of scope.questions) {
    if (q.options.length < 2) errors.push(`scope question ${q.key} has fewer than two answers`)
    if (!q.options.some((o) => o.value === q.default)) errors.push(`scope question ${q.key}: its default "${q.default}" is none of its answers`)
    for (const o of q.options) if (!o.description?.trim()) errors.push(`scope question ${q.key}: answer "${o.value}" does not say what it means`)
  }
  const condition = (c: ScopeCondition, where: string): void => {
    for (const [key, values] of Object.entries(c)) {
      const q = scope.questions.find((x) => x.key === key)
      if (!q) { errors.push(`${where}: ${key} is no scope question of the group`); continue }
      for (const v of values) if (!q.options.some((o) => o.value === v)) errors.push(`${where}: ${key} = "${v}" is none of its answers`)
    }
  }
  for (const [i, c] of (scope.when ?? []).entries()) condition(c, `hub.concern.scope.when[${i}]`)
  for (const [i, r] of (rules ?? []).entries()) {
    condition(r.when, `hub.concern.scopeAnswers[${i}].when`)
    for (const [key, value] of Object.entries(r.answers)) {
      const param = params?.find((p) => p.key === key)
      if (!param) errors.push(`hub.concern.scopeAnswers[${i}]: the pack asks no question ${key}`)
      else if (param.options?.length && !param.options.some((o) => o.value === value)) errors.push(`hub.concern.scopeAnswers[${i}]: ${key} = "${value}" is none of its options`)
    }
  }
  return errors
}

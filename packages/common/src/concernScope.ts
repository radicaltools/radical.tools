// ─── The project profile ────────────────────────────────────────────────────
// Five questions about the project, the same for the whole Hub (how large it
// is, who uses it, what it keeps about people, whether anyone outside calls
// its API, how soon it must be back), and one rule for each pack on their
// answers that says whether the pack is on. Both are the catalogue's
// (packages/hub-catalogue/profile.ts and `on` in each spec); the build copies
// them into every pack (hub.concern.scope), so whoever reads a pack reads its
// rule. The answers are kept in the model's check.json (`profile`), and
// radical check, the Inspector, get_issues, Studio's Hub dialog and Radical
// Forge go by them. ADR The Hub holds best practices, switched on by a
// project profile.

import type { TemplateParam } from './hubFormat'

/** The `group` of every pack's scope: the questions are the project's, not
 *  one group's of packs. */
export const PROFILE_GROUP = 'project'

/** One of the profile's questions. */
export interface ScopeQuestion {
  key: string
  label: string
  /** Its name in a word or two, to say an answer with ("Size: one team"). */
  title?: string
  /** `says`: the answer as a sentence about the project ("a team builds
   *  it"), for a pack's rule in words; `orMore`: the same for this answer
   *  and all after it ("a team or more builds it"). */
  options: Array<{ value: string; label: string; description: string; says?: string; orMore?: string }>
  /** The answer when nothing says otherwise: the smaller, simpler system. */
  default: string
  /** Why the group asks it, for the person and the AI. */
  hint?: string
  /** A wrong default would leave people without the protection they need: an
   *  answer after the default in the list stands in Radical Forge as the AI's
   *  guess when it quotes no words of the description. */
  guess?: boolean
}

/** A condition on the profile's answers: every key named must have one of the
 *  answers listed (AND). */
export type ScopeCondition = Record<string, string[]>

/** What a pack carries of the profile: its questions, and the pack's rule.
 *  `when` absent: on for every project; []: for none, only a description
 *  that calls for it brings it in; otherwise on when any condition holds. */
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

/** The answers with each question left unanswered, or given an answer it does
 *  not have, at its default. A misspelt answer otherwise met no pack's rule
 *  and switched every pack off. */
export const fullScopeAnswers = (questions: ScopeQuestion[], answers: ScopeAnswers | undefined): ScopeAnswers =>
  Object.fromEntries(questions.map((q) => [q.key, q.options.find((o) => o.value === answers?.[q.key])?.value ?? q.default]))

const holds = (condition: ScopeCondition, answers: ScopeAnswers): boolean =>
  Object.entries(condition).every(([key, values]) => values.includes(answers[key]))

/** Whether a pack is on for the profile's answers (its scope's
 *  questions at their defaults where unanswered). A pack with no scope is. */
export function inScope(scope: ConcernScope | undefined, answers: ScopeAnswers | undefined): boolean {
  if (!scope?.when) return true
  const full = fullScopeAnswers(scope.questions, answers)
  return scope.when.some((c) => holds(c, full))
}

/** The words for several answers that go from one to the last ("a team or
 *  more builds it"), where the question has them. */
function onwards(scope: ConcernScope, key: string, values: string[]): string | undefined {
  const options = scope.questions.find((x) => x.key === key)?.options ?? []
  const first = options.findIndex((o) => values.includes(o.value))
  if (first < 0 || values.length < 2 || !options.slice(first).every((o) => values.includes(o.value))) return undefined
  return options[first].orMore
}

const answerWords = (scope: ConcernScope, key: string, values: string[]): string => {
  const range = onwards(scope, key, values)
  if (range) return range
  const q = scope.questions.find((x) => x.key === key)
  const options = q?.options ?? []
  const picked = values.map((v) => options.find((o) => o.value === v))
  if (picked.every((o) => o?.says)) return picked.map((o) => o!.says).join(' or ')
  return `${q?.title ?? q?.label ?? key}: ${values.map((v, i) => picked[i]?.label ?? v).join(' or ')}`
}

/** A pack's rule in words, to follow "when": "a team or more builds it",
 *  "customers use it and it keeps data about people"; "every project" for a
 *  pack without conditions. */
export function ruleInWords(scope: ConcernScope | undefined): string {
  if (!scope?.when) return 'every project'
  return scope.when.map((c) => Object.entries(c).map(([key, values]) => answerWords(scope, key, values)).join(' and ')).join('; or ')
}

/** Why a pack is on, in words: "it is more than a prototype", the condition
 *  met rather than the answer given, or the answer itself where the condition
 *  has no words of its own; "every project" for a pack without conditions. Empty for a pack that is off. */
export function whyOn(scope: ConcernScope | undefined, answers: ScopeAnswers | undefined): string {
  if (!scope?.when) return 'every project'
  const full = fullScopeAnswers(scope.questions, answers)
  const met = scope.when.find((c) => holds(c, full))
  return met ? Object.entries(met).map(([key, values]) => onwards(scope, key, values) ?? answerWords(scope, key, [full[key]])).join(' and ') : ''
}

/** Which answers would switch a pack on that is off, in words. Empty for a
 *  pack that is on. */
export const whyOff = (scope: ConcernScope | undefined, answers: ScopeAnswers | undefined): string =>
  inScope(scope, answers) ? '' : ruleInWords(scope)

/** The answers as a link holds them, the Hub's own and its one into Studio:
 *  "SIZE:team,USERS:public". */
export const formatProfile = (profile: ScopeAnswers): string => Object.entries(profile).map(([key, value]) => `${key}:${value}`).join(',')

/** The answers a link holds, as they stand in it (profileProblem says
 *  whether they are the profile's); none for a text that holds none. */
export function parseProfile(text: string | null | undefined): ScopeAnswers | undefined {
  const pairs = (text ?? '').split(',').map((pair) => pair.trim().split(':')).filter((p) => p.length === 2 && p[0] && p[1])
  return pairs.length ? Object.fromEntries(pairs) as ScopeAnswers : undefined
}

/** Every answer that is none of the profile's, in words. */
export const profileProblems = (questions: ScopeQuestion[], answers: Record<string, unknown>): string[] =>
  Object.entries(answers).flatMap(([key, value]) => {
    const q = questions.find((x) => x.key === key)
    if (!q) return [`the project profile has no question ${key}; it asks ${questions.map((x) => x.key).join(', ')}`]
    return q.options.some((o) => o.value === value) ? [] : [`"${String(value)}" is not an answer to ${key}; it is one of ${q.options.map((o) => o.value).join(', ')}`]
  })

/** Why the answers are none of the profile's, or null. */
export const profileProblem = (questions: ScopeQuestion[], answers: Record<string, unknown>): string | null =>
  profileProblems(questions, answers)[0] ?? null

/** Those of the answers the profile has, the rest left out. */
export const knownAnswers = (questions: ScopeQuestion[], answers: ScopeAnswers): ScopeAnswers =>
  Object.fromEntries(Object.entries(answers).filter(([key, value]) => !profileProblems(questions, { [key]: value }).length))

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
  if (!scope) return ['hub.concern.scope is missing: the project profile\'s questions and the pack\'s rule']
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

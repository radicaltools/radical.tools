// ─── Radical Forge — the Hub check ──────────────────────────────────────────
// Twice in a run Forge checks what the model needs from the Hub's concern
// packs: before the C4 stage and after it (hubCheckFollows). The stages
// before C4 model what the system does; the Hub matters once it comes to
// how it is built (the user, 2026-11-30: "focus on the functional
// requirements ... and only look at the Hub when it matters for the
// implementation, that is the C4 model"). Before C4, so that the
// architecture builds on the decisions that shape it (who signs in, what
// personal data is kept); after it, for the packs its containers and stores
// raise. First by rule: the packs that are on for the project's profile and
// whose trigger finds elements of the model that no decision settles wake.
// The profile's five questions (../../concernScope.ts) are asked the first
// time, the AI proposing the answers the description gives, and not at all
// when the model's check.json holds the answers. Then the AI looks over the
// model and the rest of the Hub and proposes packs whose triggers cannot fire
// yet (no database before the C4 stage), each with its reason. The person
// confirms; what they keep comes in (bound where its trigger points, or
// unbound until the C4 stage binds it), and a woken pack that is on and that
// they leave out is recorded as not needed, in the one ADR that holds them
// all; one that is off needs no record, the profile says why. A pack decided
// once is not asked about again. Studio shows it as a card, the MCP server as
// forge_hub_check; both save the profile to check.json. ADR The Hub holds
// best practices, switched on by a project profile.

import type { C4Node, C4Relation } from '../../c4'
import { alreadyProposed, CONCERN_GROUPS, decisionMade, openConcerns, type ConcernPack } from '../../concerns'
import { fullScopeAnswers, inScope, PROFILE_GROUP, type ScopeAnswers, type ScopeQuestion } from '../../concernScope'
import type { Metamodel } from '../../metamodel'
import type { ClarifyStageQuestion } from './clarify'
import { CONCERNS_QUESTION_ID, CONCERN_QUESTION_PREFIX, concernAnswersOf, concernQuestionLines, isConcernProposal, quotesDescription, shownClarifyQuestions, type ConcernProposal } from './concerns'
import { FORGE_STAGES, type ForgeStageId } from './prompts'

/** The stage the Hub is checked before, and after. */
export const HUB_CHECK_STAGE: ForgeStageId = 'c4'

/** Whether the Hub check follows a stage: the last stage run before C4 (the
 *  stages between it and C4 left out), and C4 itself. */
export function hubCheckFollows(stageId: ForgeStageId, skipped: ReadonlySet<ForgeStageId> = new Set()): boolean {
  const order = FORGE_STAGES.map((st) => st.id)
  const at = order.indexOf(stageId)
  const c4 = order.indexOf(HUB_CHECK_STAGE)
  if (at === c4) return true
  return at >= 0 && at < c4 && order.slice(at + 1, c4).every((id) => skipped.has(id))
}

/** What a run keeps of its Hub checks. */
export interface HubCheckState {
  /** The project profile's answers, under PROFILE_GROUP; none before they are given. */
  scope: Record<string, ScopeAnswers>
  /** The packs decided: brought in, recorded as not needed, or left out. */
  decided: string[]
}

/** A run's state before its first check, with the profile the model's
 *  check.json holds, if any: its questions are then not asked again. */
export const emptyHubCheckState = (profile?: ScopeAnswers): HubCheckState => ({ scope: profile ? { [PROFILE_GROUP]: profile } : {}, decided: [] })

/** What a Hub check is about: the packs that woke, those the AI may propose. */
export interface HubCheckPlan {
  /** Packs whose trigger finds elements no decision settles, not decided yet,
   *  with the labels of what each is open for. */
  woken: Array<{ pack: ConcernPack; openFor: string[]; labels: string[] }>
  /** Packs neither woken nor decided, in the run or in the model: what the AI may propose. */
  others: ConcernPack[]
}

/** The Hub check's plan for the model as it stands. A pack whose decision
 *  is in the model and waits for its answer is not asked about again. */
export function planHubCheck(
  packs: ConcernPack[], nodes: Record<string, C4Node>, relations: Record<string, C4Relation>, metamodel: Metamodel | undefined, state: HubCheckState,
): HubCheckPlan {
  const decided = new Set(state.decided)
  const open = openConcerns(packs, nodes, relations, metamodel, state.scope[PROFILE_GROUP]).filter((s) => !decided.has(s.pack.id) && !alreadyProposed(s.pack, nodes))
  const woken = open.map((s) => ({ pack: s.pack, openFor: s.open, labels: s.open.map((id) => nodes[id]?.label ?? id) }))
  const wokenIds = new Set(woken.map((w) => w.pack.id))
  return { woken, others: packs.filter((p) => !decided.has(p.id) && !wokenIds.has(p.id) && !decisionMade(p, nodes)) }
}

/** What a pack's profile answers are kept under, and the questions (none
 *  for a pack whose catalogue carries no scope). */
const scopeQuestionsOf = (pack: ConcernPack): ScopeQuestion[] => pack.concern.scope?.questions ?? []
const groupOf = (pack: ConcernPack): string => pack.concern.scope?.group ?? pack.concern.group ?? ''

/** The questions of `packs` not answered yet: the project profile's, once. */
export function groupsToAsk(packs: ConcernPack[], state: HubCheckState): Array<{ group: string; name: string; questions: ScopeQuestion[] }> {
  const out: Array<{ group: string; name: string; questions: ScopeQuestion[] }> = []
  for (const p of packs) {
    const group = groupOf(p)
    const questions = scopeQuestionsOf(p)
    if (!group || !questions.length || state.scope[group] || out.some((g) => g.group === group)) continue
    out.push({ group, name: group === PROFILE_GROUP ? 'Project profile' : CONCERN_GROUPS.find((g) => g.id === group)?.label ?? group, questions })
  }
  return out
}

/** Whether a pack is on for the run's profile answers. */
export const packInScope = (pack: ConcernPack, scope: Record<string, ScopeAnswers>): boolean =>
  inScope(pack.concern.scope, scope[groupOf(pack)])

// ─── The AI's part ──────────────────────────────────────────────────────────

/** A scope answer or a pack the AI proposed. */
export interface HubProposal {
  scope: Array<{ group: string; key: string; answer: string; because?: string; guess?: string }>
  packs: Array<{ id: string; because: string }>
  /** Answers to the woken packs' own questions the description settles. */
  answers: ConcernProposal[]
}

/** How to answer the questions a wrong default of which would leave people
 *  without protection (ScopeQuestion.guess); none when none is asked. */
const guessLines = (questions: ScopeQuestion[], said: string): string[] => {
  const keys = questions.filter((q) => q.guess).map((q) => q.key)
  return keys.length ? [`${keys.join(' and ')}: answer for everyone it concerns, the widest group and the most sensitive data, not only for those it mentions most. When the description implies more than the default without saying it, give that answer with ${said}: it is shown as a guess.`] : []
}

const packLine = (p: ConcernPack): string => `- ${p.id} | ${p.name} (${CONCERN_GROUPS.find((g) => g.id === p.concern.group)?.label ?? p.concern.group}): ${p.description}`

/** The prompt of a Hub check's AI call (Studio) or its brief (over MCP):
 *  the description, the woken packs, the project profile while it is not
 *  answered, the other packs to propose from. */
export function buildHubCheckPrompt(
  description: string, stageTitle: string, plan: HubCheckPlan, state: HubCheckState, modelSummary: string, mode: 'json' | 'ask',
): string {
  const ask = groupsToAsk([...plan.woken.map((w) => w.pack), ...plan.others], state)
  const lines = [
    `Radical Forge has finished the "${stageTitle}" stage. Check what the model needs from the Hub's concern packs before the next stage.`,
    '',
    'System description:', '"""', description.trim(), '"""',
    '',
    'The model now:', modelSummary,
  ]
  if (plan.woken.length) {
    lines.push('', 'Packs the model raises (their trigger finds elements no decision settles):',
      ...plan.woken.map((w) => `${packLine(w.pack)} Open for: ${w.labels.slice(0, 6).map((l) => `"${l}"`).join(', ')}${w.labels.length > 6 ? ', …' : ''}.`))
  }
  if (plan.woken.length) lines.push(...concernQuestionLines(plan.woken.map((w) => w.pack)))
  if (ask.length) {
    lines.push('', 'The project profile, not answered yet (key: question [value = answer: when to pick it], default). The answers switch each pack on or off by its rule, and are kept with the model:')
    for (const g of ask) {
      lines.push(`${g.name} (${g.group}):`, ...g.questions.map((q) => `  - ${q.key}: ${q.label} [${q.options.map((o) => `${o.value} = ${o.label}: ${o.description}`).join('; ')}] (default ${q.default})`))
    }
  }
  if (plan.others.length) {
    lines.push('', 'Other packs of the Hub, whose triggers do not fire on the model yet (no database, API or screen in it yet):', ...plan.others.map(packLine))
  }
  if (mode === 'json') {
    lines.push(
      '',
      'Answer with JSON only: {"scope": [{"group": group id, "key": question key, "answer": value, "because": the words of the description it rests on, quoted as written}], "packs": [{"id": pack id, "because": why this system needs it, quoting the description or naming the elements}], "answers": [{"pack": pack id, "key": question key, "answer": option value, or for a question without options the words themselves, "because": the words of the description, quoted}]}.',
      'answers: only the raised packs\' questions the description clearly settles; the rest take their defaults. A question without a default is the person\'s own choice: answer it only with what the description says, never with a proposal of yours.',
      'scope: answer every question above the description settles or plainly implies, "because" quoting its words exactly as written; leave out one it says nothing about (its default is taken). The model\'s size or contents are no evidence: an answer whose "because" quotes no words of the description is dropped and the default stands.',
      ...guessLines(ask.flatMap((g) => g.questions), 'the reason in your own words'),
      'packs: only those of the other packs this system plainly needs that the next stages will build on (who signs in before the containers are drawn, personal data before the stores); none when nothing calls for one.',
    )
  } else {
    lines.push(
      '',
      'Ask the user the questions of the project profile above in one message, proposing for each the answer the description settles (quoting its words) and the default where it says nothing; the model\'s size or contents are no evidence for an answer. Then propose, from the other packs, those this system plainly needs that the next stages will build on, each with its reason.',
      ...guessLines(ask.flatMap((g) => g.questions), 'your reason, said to be your guess'),
      'Call forge_hub_check again with scope (the profile\'s answers the user accepted: { project: { KEY: value } }) and propose (the ids of the packs the user agreed to): it says which packs the profile switches on, for the user to confirm; then forge_hub_check with apply: true brings them in.',
    )
  }
  return lines.join('\n')
}

/** Whether `because` rests on the description's own words: one of the
 *  pieces it quotes ("…"), or the whole of it, of two words or more, as
 *  written there. The model's size or contents are no such words. */
export function restsOnDescription(description: string, because: unknown): boolean {
  if (typeof because !== 'string') return false
  const quoted = [...because.matchAll(/["“„]([^"“”„]+)["”]/g)].map((m) => m[1])
  return [...quoted, because].some((piece) => piece.trim().split(/\s+/).length >= 2 && quotesDescription(description, piece))
}

/** The answers without the guesses that would switch off a pack that is on
 *  without them: that anyone uses it, guessed alone, took Authentication and
 *  Authorization away, since nobody signs in to a public site that keeps
 *  nothing about people. Guessed with personal data it takes nothing. */
function withoutLosses(packs: ConcernPack[], scope: HubProposal['scope']): HubProposal['scope'] {
  const on = (answers: HubProposal['scope']): ConcernPack[] => packs.filter((p) => {
    const s = p.concern?.scope
    const value = (a: HubProposal['scope'][number]): string => s?.questions.find((q) => q.key === a.key)?.options.find((o) => o.label === a.answer)?.value ?? a.answer
    return inScope(s, Object.fromEntries(answers.filter((a) => a.group === s?.group).map((a) => [a.key, value(a)])))
  })
  const kept = scope.filter((a) => !a.guess)
  const before = on(kept)
  // Until none more fits: one guess may stand only with another.
  for (let left = scope.filter((a) => a.guess); left.length;) {
    const fits = left.filter((a) => { const now = on([...kept, a]); return before.every((p) => now.includes(p)) })
    if (!fits.length) break
    kept.push(fits[0])
    left = left.filter((a) => a !== fits[0])
  }
  return scope.filter((a) => kept.includes(a))
}

/** Reads the AI's JSON answer; an answer it cannot read proposes nothing.
 *  With the description, an answer other than its question's default counts
 *  only when it rests on the description's words (restsOnDescription), and is
 *  dropped otherwise, the default standing: the AI once answered that "a
 *  team" builds a one-shop system because the model had grown to 112
 *  elements, and that answer brought in nine packs (live run 6, 2026-11-29).
 *  A question marked `guess` (who uses it, what it keeps about people) also
 *  takes an answer that asks for more than its default, as a guess: dropped,
 *  a shop that keeps its customers' names had no Personal data (live run of
 *  2026-12-22). A guess that would switch a pack off is dropped too
 *  (withoutLosses). */
export function readHubProposal(text: string, packs: ConcernPack[], description?: string): HubProposal {
  const [from, to] = [text.indexOf('{'), text.lastIndexOf('}')]
  if (from < 0 || to < from) return { scope: [], packs: [], answers: [] }
  try {
    const raw = JSON.parse(text.slice(from, to + 1)) as { scope?: unknown; packs?: unknown; answers?: unknown }
    const grounded = (answer: string, because: unknown, defaults: Array<string | undefined>): boolean =>
      description === undefined || defaults.includes(answer) || restsOnDescription(description, because)
    const scopeQuestion = (group: string, key: string): ScopeQuestion | undefined =>
      packs.find((p) => p.concern?.scope?.group === group)?.concern?.scope?.questions.find((q) => q.key === key)
    const standsAsGuess = (a: { group: string; key: string; answer: string; because?: string }): boolean => {
      const q = scopeQuestion(a.group, a.key)
      return description !== undefined && !!q?.guess && typeof a.because === 'string' && !!a.because.trim() && !restsOnDescription(description, a.because)
        && q.options.findIndex((o) => o.value === a.answer || o.label === a.answer) > q.options.findIndex((o) => o.value === q.default)
    }
    // A default kept without the description's words keeps no "because":
    // the form shows a reason as the description's words only when it is.
    const quoted = <T extends { because?: string }>(a: T): T => (description === undefined || restsOnDescription(description, a.because) ? a : { ...a, because: undefined })
    const settled = (Array.isArray(raw.scope) ? raw.scope : []).filter((a): a is { group: string; key: string; answer: string; because?: string } =>
      !!a && typeof a.group === 'string' && typeof a.key === 'string' && typeof a.answer === 'string')
      .filter((a) => { const q = scopeQuestion(a.group, a.key); return standsAsGuess(a) || grounded(a.answer, a.because, [q?.default, q?.options.find((o) => o.value === q.default)?.label]) })
      .map((a): HubProposal['scope'][number] => (standsAsGuess(a) ? { ...a, because: undefined, guess: a.because!.trim() } : quoted(a)))
    const scope = withoutLosses(packs, settled)
    const ids = new Set(packs.map((p) => p.id))
    const proposed = (Array.isArray(raw.packs) ? raw.packs : []).filter((p): p is { id: string; because: string } =>
      !!p && typeof p.id === 'string' && ids.has(p.id)).map((p) => ({ id: p.id, because: typeof p.because === 'string' ? p.because : '' }))
    const answers = (Array.isArray(raw.answers) ? raw.answers : []).filter(isConcernProposal).filter((a) => {
      const param = packs.find((p) => p.id === a.pack)?.templateParams?.find((t) => t.key === a.key)
      return grounded(a.answer, a.because, [param?.defaultValue, param?.options?.find((o) => o.value === param.defaultValue)?.label])
    }).map(quoted)
    return { scope, packs: proposed, answers }
  } catch {
    return { scope: [], packs: [], answers: [] }
  }
}

// ─── The form and the decision ──────────────────────────────────────────────

/** The ids of the profile's questions in the form: `scope:project:<KEY>`. */
export const SCOPE_QUESTION_PREFIX = 'scope:'

/** The packs a Hub check is about: those woken and those the AI proposed. */
export interface HubCandidate { pack: ConcernPack; openFor: string[]; because?: string }

export function hubCandidates(plan: HubCheckPlan, proposal: HubProposal): HubCandidate[] {
  const out: HubCandidate[] = plan.woken.map((w) => ({ pack: w.pack, openFor: w.openFor }))
  for (const p of proposal.packs) {
    const pack = plan.others.find((o) => o.id === p.id)
    if (pack && !out.some((c) => c.pack.id === p.id)) out.push({ pack, openFor: [], because: p.because })
  }
  return out
}

/** The profile's questions to show while they are not answered, each starting at the AI's answer (marked with its words) or its default. */
export function hubScopeQuestions(candidates: HubCandidate[], state: HubCheckState, proposal: HubProposal): ClarifyStageQuestion[] {
  return groupsToAsk(candidates.map((c) => c.pack), state).flatMap((g) => g.questions.map((q): ClarifyStageQuestion => {
    const answer = proposal.scope.find((a) => a.group === g.group && a.key === q.key)
    const proposed = answer && q.options.find((o) => o.value === answer.answer || o.label === answer.answer)
    return {
      id: `${SCOPE_QUESTION_PREFIX}${g.group}:${q.key}`,
      question: `${g.name} — ${q.label}`,
      kind: 'select',
      options: q.options.map((o) => o.label),
      defaultOption: (proposed ?? q.options.find((o) => o.value === q.default))!.label,
      ...(proposed && answer!.because?.trim() ? { fromDescription: answer!.because.trim() } : {}),
      ...(proposed && answer!.guess ? { guess: answer!.guess } : {}),
    }
  }))
}

/** The scope answers the form gives (labels to values), merged over the
 *  run's: a question not answered takes what it started at. */
export function scopeOfForm(questions: ClarifyStageQuestion[], answers: Record<string, string | string[]> | undefined, candidates: HubCandidate[], state: HubCheckState): Record<string, ScopeAnswers> {
  const scope: Record<string, ScopeAnswers> = { ...state.scope }
  for (const q of questions) {
    if (!q.id.startsWith(SCOPE_QUESTION_PREFIX)) continue
    const [group, key] = q.id.slice(SCOPE_QUESTION_PREFIX.length).split(':')
    const def = candidates.map((c) => c.pack.concern.scope).find((s) => s?.group === group)?.questions.find((x) => x.key === key)
    const raw = answers?.[q.id]
    const label = (Array.isArray(raw) ? raw[0] : raw) ?? q.defaultOption
    const option = def?.options.find((o) => o.label === label || o.value === label)
    if (option) scope[group] = { ...(scope[group] ?? {}), [key]: option.value }
  }
  // A group asked now keeps its defaults for what the form left out.
  for (const c of candidates) {
    const s = c.pack.concern.scope
    if (s && scope[s.group]) scope[s.group] = fullScopeAnswers(s.questions, scope[s.group])
  }
  return scope
}

/** The candidates the profile's answers switch on. */
export const pickedByRules = (candidates: HubCandidate[], scope: Record<string, ScopeAnswers>): HubCandidate[] =>
  candidates.filter((c) => packInScope(c.pack, scope))

/** What a confirmed Hub check does: the packs to bring in, the woken ones
 *  to record as not needed, and the run's state after it. A woken pack the
 *  profile switches off is recorded only when the profile cannot be kept
 *  with the model (`profileKept` false: a model in the browser). */
export function decideHubCheck(candidates: HubCandidate[], kept: string[], scope: Record<string, ScopeAnswers>, state: HubCheckState, profileKept = true): {
  bring: HubCandidate[]; notNeeded: HubCandidate[]; state: HubCheckState
} {
  const keep = new Set(kept)
  const bring = candidates.filter((c) => keep.has(c.pack.id))
  // A woken pack left out is open in the model: recorded, so the check
  // passes; one the AI proposed and the person left out settles nothing.
  const notNeeded = candidates.filter((c) => !keep.has(c.pack.id) && c.openFor.length && (!profileKept || packInScope(c.pack, scope)))
  return { bring, notNeeded, state: { scope, decided: [...new Set([...state.decided, ...candidates.map((c) => c.pack.id)])] } }
}

/** The Hub check's form: the project profile while it is not answered, the
 *  choice of packs (checked: those on for the answers the questions start
 *  at), and each pack's own questions, starting at the answer the AI took
 *  from the description or the pack's default. An empty place (`blank`) is a
 *  text field, empty but for what the description says. */
export function hubCheckQuestions(candidates: HubCandidate[], state: HubCheckState, proposal: HubProposal): ClarifyStageQuestion[] {
  if (!candidates.length) return []
  const scopeQuestions = hubScopeQuestions(candidates, state, proposal)
  const scope = scopeOfForm(scopeQuestions, undefined, candidates, state)
  const picked = pickedByRules(candidates, scope)
  const choose: ClarifyStageQuestion = {
    id: CONCERNS_QUESTION_ID,
    question: 'Practices to bring in now (checked: those the project profile switches on; one of them you uncheck is recorded as not needed)',
    kind: 'select',
    multiSelect: true,
    options: candidates.map((c) => c.pack.name),
    defaultOptions: picked.map((c) => c.pack.name),
  }
  const asked = candidates.flatMap(({ pack: p }) => (p.templateParams ?? []).filter((q) => q.options?.length || q.blank).map((q): ClarifyStageQuestion => {
    const ai = proposal.answers.find((a) => (a.pack === p.id || a.pack === p.name) && a.key === q.key)
    if (q.blank) {
      const said = ai?.because?.trim() ? ai.answer.trim() : ''
      return {
        id: `${CONCERN_QUESTION_PREFIX}${p.id}:${q.key}`,
        question: `${p.name} — ${q.label}${q.hint ? ` (${q.hint})` : ''}`,
        kind: 'text',
        ...(said ? { defaultOption: said, fromDescription: ai!.because!.trim() } : {}),
      }
    }
    const fromAi = ai && q.options!.find((o) => o.value === ai.answer || o.label === ai.answer)
    const byScope = concernAnswersOf(p, undefined, scope)[q.key]
    const start = fromAi ?? q.options!.find((o) => o.value === byScope) ?? q.options!.find((o) => o.value === q.defaultValue)
    return {
      id: `${CONCERN_QUESTION_PREFIX}${p.id}:${q.key}`,
      question: `${p.name} — ${q.label}`,
      kind: 'select',
      options: q.options!.map((o) => o.label),
      ...(start ? { defaultOption: start.label } : {}),
      ...(fromAi && ai!.because?.trim() ? { fromDescription: ai!.because.trim() } : {}),
    }
  }))
  return [...scopeQuestions, choose, ...asked]
}

/** After an answer of the profile changes from `before`, the choice of
 *  packs: those the change switches on checked, those it switches off
 *  unchecked; the person's other choices stay. */
export function rescopedChoice(candidates: HubCandidate[], questions: ClarifyStageQuestion[], answers: Record<string, string | string[]>, before: Record<string, string | string[]>, state: HubCheckState): string[] {
  const scope = scopeOfForm(questions, answers, candidates, state)
  const was = scopeOfForm(questions, before, candidates, state)
  const current = new Set((answers[CONCERNS_QUESTION_ID] as string[] | undefined) ?? [])
  for (const c of candidates) {
    const on = packInScope(c.pack, scope)
    if (on === packInScope(c.pack, was)) continue
    if (on) current.add(c.pack.name); else current.delete(c.pack.name)
  }
  return candidates.map((c) => c.pack.name).filter((n) => current.has(n))
}

/** The Hub check's questions to show for the answers given so far: those
 *  of the packs still checked. */
export function shownHubQuestions(questions: ClarifyStageQuestion[], candidates: HubCandidate[], answers: Record<string, string | string[]> | undefined): ClarifyStageQuestion[] {
  return shownClarifyQuestions(questions, candidates.map((c) => c.pack), answers)
}

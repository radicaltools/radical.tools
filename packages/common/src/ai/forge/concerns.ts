// ─── Radical Forge — concern packs ──────────────────────────────────────────
// What a Forge run keeps of the Hub's concern packs (../../concerns.ts): the
// packs' own questions and their answers, the one ADR that records the
// concerns left out as not needed, where a pack is bound, and what every
// later stage is told is decided. Which packs come in is the Hub check's
// (./hubCheck.ts), before the C4 stage and after it: the packs the model raises and those
// the AI proposes, as each group's scope rules pick them. A pack brought in
// before the elements it is about exist comes in unbound; the C4 stage links
// it, and what it leaves unbound is bound where the pack's trigger points.
// Studio's wizard and the MCP server's forge_* tools share it. ADR Forge
// settles concerns, C4 binds them; ADR Each concern group scopes its packs.
import type { C4Node, C4Relation } from '../../c4'
import { askedParams, bindSuggestions, CONCERN_KEY, CONCERN_OUTCOME_KEY, concernsOf, suggestedCover, type ConcernPack } from '../../concerns'
import type { ConceptInsert } from '../../hubImport'
import type { Metamodel } from '../../metamodel'
import type { ClarifyStageQuestion } from './clarify'
import { scopeAnswersFor, type ScopeAnswers } from '../../concernScope'
import type { ForgeStageId } from './prompts'

/** The clarify question in which the model names the packs it picks, and
 *  in which the user checks those to bring in (those the description calls
 *  for are checked to begin with). */
export const CONCERNS_QUESTION_ID = 'concerns'
/** The ids of a picked pack's questions: `concern:<pack id>:<KEY>`. */
export const CONCERN_QUESTION_PREFIX = 'concern:'

/** A picked pack's question the model answered from the description. */
export interface ConcernProposal {
  pack: string
  key: string
  /** One of the question's option values (or labels). */
  answer: string
  /** The description's words the answer rests on. */
  because?: string
}

/** The packs' questions, for the model to answer what the description
 *  settles (and, over MCP, to ask the rest): key, question, options. */
export function concernQuestionLines(packs: ConcernPack[], scope?: Record<string, ScopeAnswers>): string[] {
  if (!packs.length) return []
  // With scope answers, only the questions they open (the second level).
  const questionsOf = (p: ConcernPack) => (scope ? askedParams(p.templateParams, p.concern.scope?.questions, scope[p.concern.scope?.group ?? ''] ?? {}) : (p.templateParams ?? []))
  return [
    '',
    'The packs\' questions (key: question [value = answer; …], default):',
    ...packs.flatMap((p) => [
      `- ${p.id} (${p.name}):`,
      ...questionsOf(p).map((q) => `  - ${q.key}: ${q.label}${q.options?.length ? ` [${q.options.map((o) => `${o.value} = ${o.label}`).join('; ')}]` : ''}${q.defaultValue ? ` (default ${q.defaultValue})` : ''}`),
    ]),
  ]
}

/** The label of the one accepted ADR that records every open concern a
 *  system does not need (decided 2026-11-29: one ADR, not one per concern). */
export const NOT_NEEDED_LABEL = 'Concerns not needed'

/** An open concern recorded as not needed, and the elements it is open for. */
export interface NotNeededConcern { pack: ConcernPack; openFor: string[] }

/** The ADR that records the concerns this system does not need, if the
 *  model has one. */
export function notNeededAdrOf(nodes: Record<string, C4Node>): C4Node | undefined {
  return Object.values(nodes).find((n) => {
    const r = n as unknown as Record<string, unknown>
    return n.type === 'adr' && r[CONCERN_OUTCOME_KEY] === 'not-needed' && r.status === 'accepted' && n.label === NOT_NEEDED_LABEL
  })
}

const notNeededLine = (pack: ConcernPack): string =>
  `- **${pack.name}** (${pack.concern.id}): ${(pack.concern.why || pack.description || '').trim()}`

/** The one accepted ADR that records open concerns as not needed for this
 *  system, constraining where each is open: the user unchecked them in
 *  Review, or said so on the check's card. Given the model's `existing` one,
 *  its properties with these concerns added. It settles concern-unaddressed
 *  for each and needs no fitness function (adr-without-fitness-fn: nothing
 *  to check). */
export function notNeededConcernsAdr(entries: NotNeededConcern[], date: string, existing?: C4Node, reason?: string): {
  node: { type: 'adr'; label: string; properties: Record<string, string> }
  constrains: string[]
} {
  const why = reason?.trim() || 'the person running Radical Forge left them out as not needed for this system'
  const before = existing ? concernsOf(existing) : []
  const fresh = entries.filter((e) => !before.includes(e.pack.concern.id))
  const old = existing as unknown as Record<string, unknown> | undefined
  const context = [
    typeof old?.context === 'string' && old.context.trim()
      ? old.context.trim()
      : 'The Hub\'s concern packs raise these concerns for this system, and none of its decisions settles them:',
    ...fresh.map((e) => notNeededLine(e.pack)),
  ].join('\n')
  return {
    node: {
      type: 'adr',
      label: NOT_NEEDED_LABEL,
      properties: {
        status: 'accepted',
        date: typeof old?.date === 'string' && old.date ? old.date : date,
        context,
        decision: typeof old?.decision === 'string' && old.decision ? old.decision : `This system does not settle the concerns listed in the context with the Hub's packs: ${why}.`,
        consequences: 'Nothing of their packs is built or checked. Once the system changes so that one of them matters, settle it with its pack and take it off this decision.',
        alternatives: 'Settle each of them with its Hub concern pack: its decision, requirements and fitness functions.',
        [CONCERN_KEY]: [...before, ...fresh.map((e) => e.pack.concern.id)].join(', '),
        [CONCERN_OUTCOME_KEY]: 'not-needed',
      },
    },
    constrains: [...new Set(fresh.flatMap((e) => e.openFor))],
  }
}

/** The picks the user kept: those still checked in the concerns question
 *  (it starts with every pick checked); none while it is not answered (the
 *  questions skipped), as over MCP, where packs come only as the user's answers. */
export function keptConcernPacks(picked: ConcernPack[], answers: Record<string, string | string[]> | undefined): ConcernPack[] {
  const raw = answers?.[CONCERNS_QUESTION_ID]
  if (raw === undefined) return []
  const kept = new Set(Array.isArray(raw) ? raw : [raw])
  return picked.filter((p) => kept.has(p.name) || kept.has(p.id))
}

/** The clarify questions to show: an unchecked pack's questions left out. */
export function shownClarifyQuestions(
  questions: ClarifyStageQuestion[], picked: ConcernPack[], answers: Record<string, string | string[]> | undefined,
): ClarifyStageQuestion[] {
  const kept = new Set(keptConcernPacks(picked, answers).map((p) => p.id))
  const dropped = picked.filter((p) => !kept.has(p.id)).map((p) => `${CONCERN_QUESTION_PREFIX}${p.id}:`)
  return questions.filter((q) => !dropped.some((prefix) => q.id.startsWith(prefix)))
}

/** Where a pack is bound: the fewest elements that settle every element its
 *  concern is open for (or, with none open, applies to). */
export function concernBindTargets(pack: ConcernPack, nodes: Record<string, C4Node>, relations: Record<string, C4Relation>, metamodel: Metamodel | undefined): string[] {
  return suggestedCover(bindSuggestions(pack, nodes, relations, metamodel))
}

/** A line for what a Hub check brought in: each pack, where it was bound. */
export function settledConcernsLine(settled: Array<{ name: string; boundTo: string[] }>, nodes: Record<string, C4Node>): string {
  if (!settled.length) return ''
  return `Brought in the concern packs the user confirmed, each bound where its concern applies: ${settled
    .map((s) => `${s.name} (${s.boundTo.length ? s.boundTo.map((id) => `"${nodes[id]?.label ?? id}"`).join(', ') : 'unbound: nothing it applies to'})`).join(', ')}.`
}

/** Whether a value is a pack answer the model proposed. */
export function isConcernProposal(v: unknown): v is ConcernProposal {
  const a = v as Partial<ConcernProposal> | null
  return !!a && typeof a.pack === 'string' && typeof a.key === 'string' && typeof a.answer === 'string'
    && (a.because === undefined || typeof a.because === 'string')
}

/** A picked pack's answers from the clarify form (option labels) as values
 *  by question key; a question left unanswered takes its default. */
export function concernAnswersOf(pack: ConcernPack, answers: Record<string, string | string[]> | undefined, scope?: Record<string, ScopeAnswers>): Record<string, string> {
  // A question not answered takes what its group's scope answers propose, where the pack has a rule for it.
  const group = pack.concern.scope?.group
  const out: Record<string, string> = scope && group ? { ...scopeAnswersFor(pack.concern.scopeAnswers, pack.concern.scope?.questions, scope[group]) } : {}
  const asked = scope && group ? askedParams(pack.templateParams, pack.concern.scope?.questions, scope[group] ?? {}) : (pack.templateParams ?? [])
  for (const q of asked) {
    const raw = answers?.[`${CONCERN_QUESTION_PREFIX}${pack.id}:${q.key}`]
    const label = Array.isArray(raw) ? raw[0] : raw
    const option = q.options?.find((o) => o.label === label || o.value === label)
    if (option) out[q.key] = option.value
  }
  return out
}

/** What a run keeps of a pack it imported: the ids of its elements. */
export interface DecidedConcern {
  packId: string
  name: string
  concern: string
  adrIds: string[]
  fitnessIds: string[]
  requirementIds: string[]
}

export function decidedConcern(pack: ConcernPack, insert: ConceptInsert): DecidedConcern {
  const ids = (type: string) => Object.values(insert.nodes).filter((n) => n.type === type).map((n) => n.id)
  return { packId: pack.id, name: pack.name, concern: pack.concern.id, adrIds: ids('adr'), fitnessIds: ids('fitness-fn'), requirementIds: ids('requirement') }
}

/** What a stage's prompt says about the concerns the run settled: decided,
 *  so nothing of its own; and in C4, what to link to the elements it makes. */
export function buildConcernsBlock(stageId: ForgeStageId, decided: DecidedConcern[] | undefined, nodes: Record<string, C4Node>): string {
  const present = (decided ?? []).filter((d) => d.adrIds.some((id) => nodes[id]))
  if (!present.length) return ''
  const label = (id: string) => `${id} "${nodes[id]?.label ?? ''}"`
  const lines = [
    '',
    'Concerns already decided by Hub concern packs in the model, with the user\'s answers. Do not write a',
    'requirement, decision or fitness function of your own for them; build on what they say:',
    ...present.map((d) => `- ${d.name}: ${d.adrIds.filter((id) => nodes[id]).map(label).join(', ')}`),
  ]
  if (stageId === 'c4') {
    lines.push(
      '',
      'Link each of them to the elements it is about as you create those (the ones people or other systems',
      'reach for authentication, the stores for personal data and backups, and so on): add_relation constrains',
      'from the decision and from each of its fitness functions to the element, and satisfies from the element',
      'to each of its requirements. A system covers what it contains.',
      ...present.map((d) => `- ${d.name}: decision ${d.adrIds.join(', ')}; fitness functions ${d.fitnessIds.join(', ') || 'none'}; requirements ${d.requirementIds.join(', ') || 'none'}`),
    )
  }
  return lines.join('\n')
}

/** After the C4 stage: the relations that bind each decided pack whose
 *  decision constrains nothing to where its trigger points (suggestedCover),
 *  and a line for each, for the stage's summary. */
export function bindUnboundConcerns(
  decided: DecidedConcern[], packs: ConcernPack[],
  nodes: Record<string, C4Node>, relations: Record<string, C4Relation>, metamodel: Metamodel | undefined,
): { relations: Array<Omit<C4Relation, 'id'>>; lines: string[] } {
  const out: Array<Omit<C4Relation, 'id'>> = []
  const lines: string[] = []
  const constrains = new Set(Object.values(relations).filter((r) => r.relationType === 'constrains').map((r) => r.sourceId))
  for (const d of decided) {
    const adrs = d.adrIds.filter((id) => nodes[id] && (nodes[id] as unknown as Record<string, unknown>)[CONCERN_KEY])
    if (!adrs.length || adrs.some((id) => constrains.has(id))) continue
    const pack = packs.find((p) => p.id === d.packId)
    const where = pack ? concernBindTargets(pack, nodes, relations, metamodel) : []
    if (!where.length) {
      lines.push(`${d.name}: nothing it applies to yet, so its decision is left unbound (concern-unbound reports it).`)
      continue
    }
    for (const el of where) {
      for (const id of [...adrs, ...d.fitnessIds.filter((f) => nodes[f])]) out.push({ sourceId: id, targetId: el, relationType: 'constrains' })
      for (const id of d.requirementIds.filter((r) => nodes[r])) out.push({ sourceId: el, targetId: id, relationType: 'satisfies' })
    }
    lines.push(`${d.name}: the stage linked it to nothing, so it was bound to ${where.map((id) => `"${nodes[id].label}"`).join(', ')}, where its concern applies.`)
  }
  return { relations: out, lines }
}

const words = (text: string): string => text.toLowerCase().replace(/[\u2018\u2019\u201c\u201d"'`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Whether `quote` is words of `description`, as written (case, quotes and
 *  punctuation aside): a concern is settled only when the description
 *  calls for it, and that is checked without the AI's word for it. */
export function quotesDescription(description: string, quote: unknown): boolean {
  if (typeof quote !== 'string') return false
  const q = words(quote)
  return q.replace(/ /g, '').length >= 3 && ` ${words(description)} `.includes(` ${q} `)
}

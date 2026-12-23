// ─── Live Forge tests: judging a run ────────────────────────────────────────
// What a live Forge run (ADR Live Forge tests by hand, recordings in every
// PR) is held to, each check without a model but the last: the model passes
// its check with the implementation left out, every stage finished, the
// brief's expectations are in the model, Studio's and the agent's models of
// one brief agree within the brief's ranges, and a judging model scores the
// model against the brief.

import Anthropic from '@anthropic-ai/sdk'
import type { C4Node, C4Relation, DiagramData } from '@radical/common/c4'
import { forgeModelCheck, NOT_NEEDED_LABEL, quotesDescription, type ForgeCheck } from '@radical/common/ai/forge'
import { buildContextMessage } from '@radical/common/ai/systemPrompt'
import type { CheckConfig } from '@radical/common/check'
import { ruleInWords } from '@radical/common/concernScope'
import type { ConcernPack } from '@radical/common/concerns'

/** One thing a brief's model must have, checked without a model. */
export interface Expectation {
  /** What it is, for the report. */
  name: string
  /** The element's type. */
  type: string
  /** At least this many of them (1 by default). */
  min?: number
  /** Words its label, description or any text field holds (case aside), any of them. */
  words?: string[]
  /** A derives relation from it (a requirement) quotes one of these words. */
  quotes?: string[]
}

/** A test brief: what the person asks for, what the product owner knows
 *  beyond it, what the model must have, and how far Studio and the agent may
 *  differ. */
export interface ForgeBrief {
  id: string
  title: string
  /** The description given to Forge, as a person writes it. */
  brief: string
  /** What the simulated product owner knows, for the agent's questions. */
  owner: string
  expectations: Expectation[]
  /** The types whose counts are compared between Studio and the agent. */
  compare: string[]
  /** How many times more one side may have of a compared type (2: half to double). */
  ratio: number
  /** The judging model's least score, out of 10. */
  threshold: number
}

/** What a run left, as the checks read it. */
export interface RunSummary {
  side: 'studio' | 'agent'
  counts: Record<string, number>
  check: { gate: ForgeCheck['gate']; passes: boolean; toFix: Array<{ rule: string; message: string }>; toSettle: number }
  /** Stages stopped at their round limit. */
  stopped: string[]
  /** Tool calls that failed, as the run reported them. */
  errors: string[]
  /** Tokens (Studio) or dollars (the agent) the run took, as reported. */
  usage: Record<string, number>
  /** What the brief asked for against what the Hub's packs brought. */
  weight?: Weight
}

export interface Problem { check: 'check' | 'stages' | 'expectation' | 'compare' | 'judge'; side?: RunSummary['side']; message: string }

const texts = (node: C4Node): string =>
  Object.values(node as unknown as Record<string, unknown>).filter((v) => typeof v === 'string').join('\n').toLowerCase()

/** Counts of the model's elements by type. */
export function countsOf(data: Pick<DiagramData, 'nodes'>): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const n of data.nodes) counts[n.type] = (counts[n.type] ?? 0) + 1
  return counts
}

/** How much of a model the brief asked for and how much the Hub's concern
 *  packs brought: a judge reading the whole model cannot tell the two apart,
 *  and the live runs of 2026-11-29 were judged 2 or 3 of 10 whatever changed
 *  (7 requirements of the brief beside 47 to 165 others). */
export interface Weight {
  /** Requirements one of whose derives relations quotes the brief's words. */
  fromBrief: number
  /** The other requirements. */
  otherRequirements: number
  /** The concern packs brought in: the concerns their ADRs record, the ADR "Concerns not needed" aside. */
  packs: string[]
  /** The packs' elements: their ADRs, what traces to or implements them, the
   *  scenarios verifying those requirements and the needs they derive from. */
  packElements: string[]
}

/** The weight of a model against its brief. */
export function weightOf(data: Pick<DiagramData, 'nodes' | 'relations'>, brief: string): Weight {
  const relations = data.relations as C4Relation[]
  const byId = new Map(data.nodes.map((n) => [n.id, n]))
  const field = (n: C4Node, key: string): unknown => (n as unknown as Record<string, unknown>)[key]
  const requirements = data.nodes.filter((n) => n.type === 'requirement')
  const fromBrief = new Set(relations.filter((r) => r.relationType === 'derives' && quotesDescription(brief, (r as unknown as { quote?: unknown }).quote)).map((r) => r.sourceId))
  const packAdrs = data.nodes.filter((n) => n.type === 'adr' && typeof field(n, 'concern') === 'string' && n.label !== NOT_NEEDED_LABEL)
  const packs = [...new Set(packAdrs.flatMap((n) => String(field(n, 'concern')).split(',').map((c) => c.trim()).filter(Boolean)))].sort()
  // A pack's needs say where they came from; its requirements derive from them.
  const packNeeds = data.nodes.filter((n) => n.type === 'need' && String(field(n, 'source') ?? '').startsWith('Hub concern pack'))
  const of = new Set([...packAdrs, ...packNeeds].map((n) => n.id))
  for (const r of relations) {
    if (of.has(r.targetId) && (r.relationType === 'traces-to' || r.relationType === 'implements')) of.add(r.sourceId)
    if (r.relationType === 'derives' && packNeeds.some((n) => n.id === r.targetId) && byId.get(r.sourceId)?.type === 'requirement') of.add(r.sourceId)
  }
  for (const r of relations) if (of.has(r.targetId) && r.relationType === 'implements') of.add(r.sourceId)
  const packRequirements = new Set([...of].filter((id) => byId.get(id)?.type === 'requirement' && !fromBrief.has(id)))
  for (const r of relations) {
    if (packRequirements.has(r.targetId) && r.relationType === 'verifies') of.add(r.sourceId)
    if (packRequirements.has(r.sourceId) && r.relationType === 'derives' && byId.get(r.targetId)?.type === 'need') of.add(r.targetId)
  }
  // A need the brief's requirements derive from is the brief's, whatever a pack's requirement also derives from it.
  for (const r of relations) if (fromBrief.has(r.sourceId) && r.relationType === 'derives') of.delete(r.targetId)
  for (const id of fromBrief) of.delete(id)
  return {
    fromBrief: requirements.filter((n) => fromBrief.has(n.id)).length,
    otherRequirements: requirements.filter((n) => !fromBrief.has(n.id)).length,
    packs,
    packElements: [...of].filter((id) => byId.has(id)),
  }
}

/** The summary of a run's model: its counts and its check (check.json, or
 *  the strict gate of a new model), and, given the brief, its weight. */
export function summarize(side: RunSummary['side'], data: DiagramData, config: CheckConfig | null, extra: Pick<RunSummary, 'stopped' | 'errors' | 'usage'>, brief?: string): RunSummary {
  const check = forgeModelCheck(data, config)
  return {
    side,
    counts: countsOf(data),
    check: { gate: check.gate, passes: check.passes, toFix: check.toFix.map((f) => ({ rule: f.rule, message: f.message })), toSettle: check.toSettle.length },
    ...extra,
    ...(brief !== undefined ? { weight: weightOf(data, brief) } : {}),
  }
}

/** The problems of one side: the check, the stages, the tool calls. */
export function runProblems(run: RunSummary): Problem[] {
  const out: Problem[] = []
  if (!run.check.passes) {
    const rules = [...new Set(run.check.toFix.map((f) => f.rule))]
    out.push({ check: 'check', side: run.side, message: `the model fails its ${run.check.gate === 'strict' ? 'strict gate' : 'check.json'} on ${run.check.toFix.length} finding${run.check.toFix.length === 1 ? '' : 's'} (${rules.join(', ')})` })
  }
  for (const stage of run.stopped) out.push({ check: 'stages', side: run.side, message: `stage ${stage} stopped at its round limit` })
  if (run.errors.length) out.push({ check: 'stages', side: run.side, message: `${run.errors.length} tool call${run.errors.length === 1 ? '' : 's'} failed: ${run.errors.slice(0, 3).join(' | ')}` })
  return out
}

/** The brief's expectations the model lacks. */
export function missingExpectations(data: Pick<DiagramData, 'nodes' | 'relations'>, expectations: Expectation[]): string[] {
  const quotesOf = new Map<string, string>()
  for (const r of data.relations as C4Relation[]) {
    const quote = (r as unknown as { quote?: unknown }).quote
    if (r.relationType === 'derives' && typeof quote === 'string') quotesOf.set(r.sourceId, `${quotesOf.get(r.sourceId) ?? ''}\n${quote.toLowerCase()}`)
  }
  const missing: string[] = []
  for (const e of expectations) {
    const found = data.nodes.filter((n) => n.type === e.type
      && (!e.words?.length || e.words.some((w) => texts(n).includes(w.toLowerCase())))
      && (!e.quotes?.length || e.quotes.some((w) => (quotesOf.get(n.id) ?? '').includes(w.toLowerCase()))))
    const min = e.min ?? 1
    if (found.length < min) missing.push(`${e.name} (${found.length} of the ${min} ${e.type}${min === 1 ? '' : 's'} it needs)`)
  }
  return missing
}

/** Where Studio's and the agent's models of one brief differ beyond its ratio. */
export function compareRuns(studio: RunSummary, agent: RunSummary, brief: Pick<ForgeBrief, 'compare' | 'ratio'>): string[] {
  const out: string[] = []
  for (const type of brief.compare) {
    const a = studio.counts[type] ?? 0
    const b = agent.counts[type] ?? 0
    if (a === 0 && b === 0) continue
    if (Math.min(a, b) === 0 || Math.max(a, b) / Math.min(a, b) > brief.ratio) out.push(`${type}: Studio ${a}, agent ${b} (more than ${brief.ratio} times apart)`)
  }
  if (studio.check.passes !== agent.check.passes) out.push(`the check: Studio ${studio.check.passes ? 'passes' : 'fails'}, the agent's ${agent.check.passes ? 'passes' : 'fails'}`)
  return out
}

/** The judging model's verdict. */
/** `score` judges the model of what the brief asks, the packs' elements
 *  left out; `hub`, when the model has packs, whether the packs are those
 *  their rules call for on what the brief says. */
export interface Judgement { score: number; reasons: string; hub?: { score: number; reasons: string } }

/** The prompt the judging model gets: the brief; the model as Forge's AI
 *  sees one (bounded), the packs' elements left out; the packs, by their
 *  decisions and the rule that switches each on, with how much they weigh
 *  against the brief's own requirements; the packs of the catalogue left
 *  out, with their rules; and the answer it is to give. */
export function judgePrompt(brief: Pick<ForgeBrief, 'brief'>, data: DiagramData, catalogue: ConcernPack[] = [], weight: Weight = weightOf(data, brief.brief)): string {
  const ruleOf = (pack: ConcernPack | undefined): string => {
    if (!pack?.concern.scope) return ''
    return pack.concern.scope.when ? `; for a project where ${ruleInWords(pack.concern.scope)}` : '; for every project'
  }
  const fromPacks = new Set(weight.packElements)
  const nodes = Object.fromEntries(data.nodes.filter((n) => !fromPacks.has(n.id)).map((n) => [n.id, n]))
  const relations = Object.fromEntries((data.relations as C4Relation[]).filter((r) => !fromPacks.has(r.sourceId) && !fromPacks.has(r.targetId)).map((r) => [r.id, r]))
  const decisions = data.nodes.filter((n) => fromPacks.has(n.id) && n.type === 'adr').map((n) => {
    const concern = String((n as unknown as { concern?: unknown }).concern)
    return `- ${n.label} (${concern})${ruleOf(catalogue.find((p) => p.concern.id === concern))}`
  })
  const leftOut = catalogue.filter((p) => !weight.packs.includes(p.concern.id)).map((p) => `- ${p.name} (${p.concern.id})${ruleOf(p)}`)
  const lines = [
    'You review an architecture model an AI made from a person\'s description of a system. It has two parts: the',
    'model of what the description asks for, and cross-cutting decisions brought in from a catalogue of concern',
    'packs (each an ADR with its requirements, scenarios and checks). Judge the two apart.',
    '',
    'score: from 1 to 10, how well the first part captures what the description asks for: its requirements and rules',
    '(numbers and limits as stated), the domain, the scenarios that would test it, the lifecycle of what has one,',
    'and a plausible architecture, without inventing what was not asked. 10 is what a careful senior architect',
    'would write; 5 misses or distorts important parts.',
  ]
  if (decisions.length) {
    lines.push(
      '',
      'hub: from 1 to 10, whether the right packs came in. The packs are practices for the whole life of a system, not',
      'only for its requirements, and each has a rule that says for which projects it is meant. Judge the rules against',
      'the description, not whether you would have such a rule: a pack is right when its rule holds for the system the',
      'description gives, and missing when its rule holds and it was left out. Where the description does not say, the',
      'smaller system is assumed. 10 is every pack whose rule holds and no other; 5 is several wrong or missing; 1 is',
      'mostly wrong ones. Something no pack of the catalogue covers is not missing.',
      'Answer with JSON only: {"score": <1-10>, "reasons": "<three to six sentences>", "hub": {"score": <1-10>, "reasons": "<two to four sentences: which packs fit, which do not, which are missing>"}}.',
    )
  } else {
    lines.push('Answer with JSON only: {"score": <1-10>, "reasons": "<three to six sentences: what is right, what is missing or wrong>"}.')
  }
  lines.push('', 'The description:', brief.brief, '', 'The model of what the description asks for:', buildContextMessage(nodes, relations))
  if (decisions.length) {
    lines.push(
      '',
      `The packs brought in: ${weight.packs.length}, with ${weight.packElements.length} elements, beside the ${weight.fromBrief} requirements that quote the description (${weight.otherRequirements} requirements in all do not). Their decisions:`,
      ...decisions,
      ...(leftOut.length ? ['', 'The packs of the catalogue left out:', ...leftOut] : []),
    )
  }
  return lines.join('\n')
}

const verdict = (j: { score?: unknown; reasons?: unknown } | null | undefined): { score: number; reasons: string } | null => {
  const score = Number(j?.score)
  return Number.isFinite(score) && score >= 1 && score <= 10 ? { score, reasons: String(j?.reasons ?? '') } : null
}

/** Reads the judging model's answer; null when it is no verdict. */
export function readJudgement(text: string): Judgement | null {
  const match = /\{[\s\S]*\}/.exec(text)
  if (!match) return null
  try {
    const j = JSON.parse(match[0]) as { score?: unknown; reasons?: unknown; hub?: { score?: unknown; reasons?: unknown } }
    const main = verdict(j)
    if (!main) return null
    const hub = verdict(j.hub)
    return hub ? { ...main, hub } : main
  } catch {
    return null
  }
}

/** Asks the judging model, on the API with `key` as Studio does. */
export async function judge(brief: ForgeBrief, data: DiagramData, key: string, model: string, catalogue: ConcernPack[] = []): Promise<Judgement> {
  const client = new Anthropic({ apiKey: key })
  let response: Anthropic.Message
  try {
    response = await client.messages.create({ model, max_tokens: 16000, messages: [{ role: 'user', content: judgePrompt(brief, data, catalogue) }] })
  } catch (error) {
    if (error instanceof Anthropic.APIError) throw new Error(`the judging model answered ${error.status}: ${error.message.slice(0, 300)}`)
    throw error
  }
  if (response.stop_reason === 'refusal') throw new Error('the judging model declined to judge')
  const text = response.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('')
  const verdict = readJudgement(text)
  if (!verdict) throw new Error(`the judging model gave no verdict: ${text.slice(0, 300)}`)
  return verdict
}

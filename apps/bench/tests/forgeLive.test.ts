// The live Forge tests (ADR Live Forge tests by hand, recordings in every
// PR): what judges a run without a model, and the workflow that starts them.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import type { C4Node, C4Relation, DiagramData } from '@radical/common/c4'
import type { ConcernPack } from '@radical/common/concerns'
import { compareRuns, judgePrompt, missingExpectations, readJudgement, runProblems, summarize, weightOf, type ForgeBrief, type RunSummary } from '../forge-live/evaluate'

const node = (id: string, type: string, label: string, extra: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label, x: 0, y: 0, width: 200, height: 80, collapsed: false, ...extra }) as unknown as C4Node
const rel = (id: string, sourceId: string, targetId: string, relationType: string, extra: Record<string, unknown> = {}): C4Relation =>
  ({ id, sourceId, targetId, relationType, ...extra }) as unknown as C4Relation
const brief = JSON.parse(readFileSync(fileURLToPath(new URL('../forge-live/briefs/click-and-collect.json', import.meta.url)), 'utf8')) as ForgeBrief

const model = (more: { nodes?: C4Node[]; relations?: C4Relation[] } = {}): DiagramData => ({
  nodes: [
    node('n', 'need', 'Click & collect', { description: brief.brief }),
    node('r1', 'requirement', 'Send the e-mail', { ears_type: 'event-driven', trigger: 'a book is ready', action: 'send the reader an e-mail' }),
    node('sm', 'state-machine', 'Reservation lifecycle', { subject: 'Reservation' }),
    node('e', 'entity', 'Reservation'),
    node('s1', 'scenario', 'Ready e-mail'), node('s2', 'scenario', 'Collected'), node('s3', 'scenario', 'Cancelled'),
    node('m', 'mockup', "Today's reservations", { description: 'For the staff at the counter' }),
    node('f', 'fitness-fn', 'Reservations load fast'),
    ...(more.nodes ?? []),
  ],
  relations: [rel('d1', 'r1', 'n', 'derives', { quote: 'Readers get an e-mail when the book is ready' }), ...(more.relations ?? [])],
  metamodel: builtInGovernanceMetamodel(),
})

describe('a live Forge run is judged without a model, but for the judging model', () => {
  it('names an expectation of the brief the model lacks, and passes once it has it (Missing expectation fails the brief)', () => {
    expect(missingExpectations(model(), brief.expectations)).toEqual(['a requirement quoting the three days (0 of the 1 requirement it needs)'])
    const cancel = node('r2', 'requirement', 'Cancel uncollected', { ears_type: 'event-driven', trigger: 'three days pass', action: 'cancel the reservation' })
    expect(missingExpectations(model({ nodes: [cancel], relations: [rel('d2', 'r2', 'n', 'derives', { quote: 'not collected in three days is cancelled' })] }), brief.expectations)).toEqual([])
  })

  it('counts what differs between Studio and the agent beyond the brief\'s ratio (Studio and agent compared)', () => {
    const run = (side: RunSummary['side'], counts: Record<string, number>, passes = true): RunSummary =>
      ({ side, counts, check: { gate: 'strict', passes, toFix: [], toSettle: 0 }, stopped: [], errors: [], usage: {} })
    expect(compareRuns(run('studio', { requirement: 9, scenario: 17 }), run('agent', { requirement: 6, scenario: 12 }), brief)).toEqual([])
    expect(compareRuns(run('studio', { requirement: 10, mockup: 4 }), run('agent', { requirement: 3, mockup: 0 }), brief))
      .toEqual(['requirement: Studio 10, agent 3 (more than 3 times apart)', 'mockup: Studio 4, agent 0 (more than 3 times apart)'])
    expect(compareRuns(run('studio', {}), run('agent', {}, false), brief)).toEqual(['the check: Studio passes, the agent\'s fails'])
  })

  it('fails a run whose model fails its check, a stage stopped at its limit, or a tool call that failed', () => {
    const summary = summarize('studio', model(), { rules: { 'requirement-unsatisfied': 'error' } }, { stopped: ['review'], errors: ['add_node: unknown type requirement'], usage: { tokens: 1 } })
    expect(summary.counts.scenario).toBe(3)
    expect(runProblems(summary).map((p) => [p.check, p.message])).toEqual([
      ['check', 'the model fails its check.json on 1 finding (requirement-unsatisfied)'],
      ['stages', 'stage review stopped at its round limit'],
      ['stages', '1 tool call failed: add_node: unknown type requirement'],
    ])
  })

  it('reads the judging model\'s verdict, and nothing else for one', () => {
    expect(readJudgement('Here: {"score": 7, "reasons": "Good."}')).toEqual({ score: 7, reasons: 'Good.' })
    expect(readJudgement('{"score": 11}')).toBeNull()
    expect(readJudgement('no json')).toBeNull()
    expect(readJudgement('{"score": 7, "reasons": "Good.", "hub": {"score": 4, "reasons": "Too much."}}')).toEqual({ score: 7, reasons: 'Good.', hub: { score: 4, reasons: 'Too much.' } })
    expect(readJudgement('{"score": 7, "reasons": "Good.", "hub": {"score": 0}}')).toEqual({ score: 7, reasons: 'Good.' })
  })

  it('weighs what the brief asked for against what the Hub\'s packs brought, and the judge sees the two apart (Hub weight judged apart)', () => {
    const pack = {
      nodes: [
        node('pn', 'need', 'Callers are who they claim', { source: 'Hub concern pack: Authentication', kind: 'brief' }),
        node('pr', 'requirement', 'Every route guarded', { ears_type: 'ubiquitous', action: 'refuse a call without a credential' }),
        node('pa', 'adr', 'Sign in with an identity provider', { concern: 'authentication', status: 'accepted' }),
        node('pf', 'fitness-fn', 'No route unguarded'),
        node('ps', 'scenario', 'Call without credential'),
        node('nn', 'adr', 'Concerns not needed', { concern: 'eu-dora, tenant-isolation', status: 'accepted' }),
      ],
      relations: [
        rel('p1', 'pr', 'pn', 'derives', { quote: 'Callers are who they claim' }), rel('p2', 'pf', 'pa', 'implements'),
        rel('p3', 'ps', 'pr', 'verifies'), rel('p4', 'pr', 'pa', 'traces-to'),
      ],
    }
    const data = model(pack)
    const weight = weightOf(data, brief.brief)
    expect(weight).toMatchObject({ fromBrief: 1, otherRequirements: 1, packs: ['authentication'] })
    expect([...weight.packElements].sort()).toEqual(['pa', 'pf', 'pn', 'pr', 'ps'])
    expect(summarize('agent', data, null, { stopped: [], errors: [], usage: {} }, brief.brief).weight).toEqual(weight)
    const prompt = judgePrompt(brief, data)
    expect(prompt).toContain('The packs brought in: 1, with 5 elements, beside the 1 requirements that quote the description')
    expect(prompt).toContain('- Sign in with an identity provider (authentication)')
    expect(prompt).toContain('"hub": {"score"')
    // With the catalogue, each pack has the rule that switches it on, and so have those left out.
    const scope = (when?: Array<Record<string, string[]>>) => ({ group: 'project', questions: [{ key: 'DATA', label: 'What does it keep about people?', default: 'none', options: [{ value: 'none', label: 'nothing', description: 'n', says: 'it keeps nothing about people' }, { value: 'personal', label: 'personal data', description: 'p', says: 'it keeps personal data' }] }], ...(when ? { when } : {}) })
    const catalogue = [
      { id: 'concern-authentication', name: 'Authentication', concern: { id: 'authentication', scope: scope([{ DATA: ['personal'] }]) } },
      { id: 'concern-ci-cd', name: 'CI/CD', concern: { id: 'ci-cd', scope: scope() } },
    ] as unknown as ConcernPack[]
    const ruled = judgePrompt(brief, data, catalogue)
    expect(ruled).toContain('- Sign in with an identity provider (authentication); for a project where it keeps personal data')
    expect(ruled.slice(ruled.indexOf('The packs of the catalogue left out:'))).toBe('The packs of the catalogue left out:\n- CI/CD (ci-cd); for every project')
    // The model of the brief shows none of the packs' elements.
    const brief_ = prompt.slice(prompt.indexOf('The model of what the description asks for:'), prompt.indexOf('The packs brought in:'))
    expect(brief_).toContain('Send the e-mail')
    expect(brief_).not.toContain('Every route guarded')
    // A model without packs is judged on the brief alone.
    expect(judgePrompt(brief, model())).not.toContain('"hub"')
  })
})

describe('the Forge live workflow', () => {
  it('starts only by hand, with the model as an input and the key from a secret (Forge live workflow only by hand)', () => {
    const yml = readFileSync(fileURLToPath(new URL('../../../.github/workflows/forge-live.yml', import.meta.url)), 'utf8')
    const on = /^on:\n((?:[ \t]+.*\n|\n)+)/m.exec(yml)![1]
    expect(on.split('\n').filter((l) => /^ {2}\S/.test(l)).map((l) => l.trim())).toEqual(['workflow_dispatch:'])
    expect(on).toMatch(/model:/)
    expect(yml).toMatch(/ANTHROPIC_API_KEY: \$\{\{ secrets\.[A-Z_]+ \}\}/)
  })
})

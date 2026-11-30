import { describe, expect, it } from 'vitest'
import {
  buildHubCheckPrompt, CONCERNS_QUESTION_ID, decideHubCheck, emptyHubCheckState, groupsToAsk, hubCandidates, hubCheckQuestions,
  hubCheckFollows, pickedByRules, planHubCheck, readHubProposal, rescopedChoice, restsOnDescription, scopeOfForm,
} from '../src/ai/forge'
import type { ConcernPack } from '../src/concerns'
import { builtInGovernanceMetamodel } from '../src/metamodel'
import type { C4Node, C4Relation } from '../src/c4'
import type { ScopeQuestion } from '../src/concernScope'

const TENANCY: ScopeQuestion = { key: 'TENANCY', label: 'How many organisations?', default: 'one', options: [{ value: 'one', label: 'one organisation', description: 'one' }, { value: 'shared', label: 'several, sharing', description: 'several' }] }
const USERS: ScopeQuestion = { key: 'USERS', label: 'Who uses its screens?', default: 'staff', options: [{ value: 'staff', label: 'our staff', description: 's' }, { value: 'consumers', label: 'customers or the public', description: 'c' }] }
const pack = (id: string, name: string, group: string, questions: ScopeQuestion[], when: Array<Record<string, string[]>> | undefined, trigger: string): ConcernPack => ({
  id, name, description: `${name}.`,
  concern: { id: id.replace(/^concern-/, ''), trigger, applyTo: 'target', why: `${name} matters.`, group, scope: { group, questions, ...(when ? { when } : {}) } },
  templateParams: [{ key: 'LEVEL', label: 'How far?', defaultValue: 'some', options: [{ value: 'some', label: 'some' }, { value: 'all', label: 'all' }] }],
})
const ON_DB = 'LIST NODES WHERE type = "database"'
const ON_WEB = 'LIST RELATIONS WHERE source.type = "person" AND target.type = "webapp"'
const PACKS = [
  pack('concern-backup-recovery', 'Backup', 'operability', [TENANCY], undefined, ON_DB),
  pack('concern-tenant-isolation', 'Tenant isolation', 'security', [TENANCY], [{ TENANCY: ['shared'] }], ON_DB),
  pack('concern-accessibility', 'Accessibility', 'ux', [USERS], [{ USERS: ['consumers'] }], ON_WEB),
  pack('concern-authentication', 'Authentication', 'security', [TENANCY], undefined, ON_WEB),
]
const box = { x: 0, y: 0, width: 200, height: 100, collapsed: false }
const node = (id: string, type: string, label: string): C4Node => ({ id, type, label, ...box } as C4Node)
const nodes = { db: node('db', 'database', 'Orders DB') }
const mm = builtInGovernanceMetamodel()
const none: Record<string, C4Relation> = {}

describe('the Hub check after a stage', () => {
  it('follows the last stage run before C4 and C4 itself, not the stages that model what the system does (Hub check before and after C4)', () => {
    expect(['requirements', 'domain', 'fitness', 'scenarios', 'states', 'processes', 'mockups', 'c4', 'review'].filter((id) => hubCheckFollows(id as never)))
      .toEqual(['mockups', 'c4'])
    // Mockups left out: the Processes stage is the last before C4.
    expect(hubCheckFollows('processes', new Set(['mockups']))).toBe(true)
    expect(hubCheckFollows('states', new Set(['mockups']))).toBe(false)
  })

  it('the packs whose trigger finds elements wake, the rest the AI may propose, and a decided pack is not asked again (Hub check before and after C4)', () => {
    const plan = planHubCheck(PACKS, nodes, none, mm, emptyHubCheckState())
    expect(plan.woken.map((w) => w.pack.id)).toEqual(['concern-backup-recovery', 'concern-tenant-isolation'])
    expect(plan.woken[0].labels).toEqual(['Orders DB'])
    expect(plan.others.map((p) => p.id)).toEqual(['concern-accessibility', 'concern-authentication'])
    const later = planHubCheck(PACKS, nodes, none, mm, { scope: {}, decided: ['concern-tenant-isolation', 'concern-accessibility'] })
    expect(later.woken.map((w) => w.pack.id)).toEqual(['concern-backup-recovery'])
    expect(later.others.map((p) => p.id)).toEqual(['concern-authentication'])
    // A group is asked once.
    expect(groupsToAsk(PACKS, { scope: { security: { TENANCY: 'one' } }, decided: [] }).map((g) => g.group)).toEqual(['operability', 'ux'])

    const prompt = buildHubCheckPrompt('A bookshop with one shop.', 'Domain model', plan, emptyHubCheckState(), '(the model)', 'json')
    expect(prompt).toContain('Packs the model raises (their trigger finds elements no decision settles):')
    expect(prompt).toContain('- concern-tenant-isolation | Tenant isolation (security): Tenant isolation. Open for: "Orders DB".')
    expect(prompt).toContain('  - TENANCY: How many organisations? [one = one organisation: one; shared = several, sharing: several] (default one)')
    expect(prompt).toContain('Other packs of the Hub, whose triggers do not fire on the model yet')
    expect(prompt).toContain('- concern-accessibility | Accessibility (ux): Accessibility.')
    expect(prompt).toContain('Answer with JSON only:')
    expect(buildHubCheckPrompt('A bookshop.', 'Domain model', plan, emptyHubCheckState(), '', 'ask')).toContain('Call forge_hub_check again with scope')
  })

  it('the groups\' rules check the packs for the scope answers, the AI\'s proposals included, and a changed answer re-checks its group (Hub check picks by the groups\' rules)', () => {
    const plan = planHubCheck(PACKS, nodes, none, mm, emptyHubCheckState())
    const proposal = readHubProposal(JSON.stringify({
      scope: [{ group: 'security', key: 'TENANCY', answer: 'one', because: 'one shop' }],
      packs: [{ id: 'concern-accessibility', because: 'Readers reserve online' }, { id: 'concern-nope', because: 'x' }],
      answers: [{ pack: 'concern-backup-recovery', key: 'LEVEL', answer: 'all', because: 'every order kept' }],
    }), PACKS)
    // A pack the Hub does not have is dropped.
    expect(proposal.packs.map((p) => p.id)).toEqual(['concern-accessibility'])
    const candidates = hubCandidates(plan, proposal)
    expect(candidates.map((c) => c.pack.id)).toEqual(['concern-backup-recovery', 'concern-tenant-isolation', 'concern-accessibility'])
    expect(candidates[2]).toMatchObject({ openFor: [], because: 'Readers reserve online' })

    const questions = hubCheckQuestions(candidates, emptyHubCheckState(), proposal)
    expect(questions.map((q) => q.id)).toEqual([
      'scope:operability:TENANCY', 'scope:security:TENANCY', 'scope:ux:USERS', CONCERNS_QUESTION_ID,
      'concern:concern-backup-recovery:LEVEL', 'concern:concern-tenant-isolation:LEVEL', 'concern:concern-accessibility:LEVEL',
    ])
    expect(questions[1]).toMatchObject({ defaultOption: 'one organisation', fromDescription: 'one shop' })
    // Checked to begin with: what the rules pick for the answers the questions start at.
    const choice = questions.find((q) => q.id === CONCERNS_QUESTION_ID)!
    expect(choice.options).toEqual(['Backup', 'Tenant isolation', 'Accessibility'])
    expect(choice.defaultOptions).toEqual(['Backup'])
    expect(questions.find((q) => q.id === 'concern:concern-backup-recovery:LEVEL')).toMatchObject({ defaultOption: 'all', fromDescription: 'every order kept' })

    // Readers are the public: the UX rule now picks Accessibility; the person's other choices stay.
    const answers: Record<string, string | string[]> = { 'scope:ux:USERS': 'customers or the public', [CONCERNS_QUESTION_ID]: ['Backup'] }
    expect(rescopedChoice(candidates, questions, answers, emptyHubCheckState(), 'ux')).toEqual(['Backup', 'Accessibility'])
    const scope = scopeOfForm(questions, answers, candidates, emptyHubCheckState())
    expect(scope).toEqual({ operability: { TENANCY: 'one' }, security: { TENANCY: 'one' }, ux: { USERS: 'consumers' } })
    expect(pickedByRules(candidates, scope).map((c) => c.pack.id)).toEqual(['concern-backup-recovery', 'concern-accessibility'])

    // Confirmed: the kept ones come in; a woken one left out is recorded, a proposed one left out only decided.
    const decided = decideHubCheck(candidates, ['concern-backup-recovery'], scope, emptyHubCheckState())
    expect(decided.bring.map((c) => c.pack.id)).toEqual(['concern-backup-recovery'])
    expect(decided.notNeeded.map((c) => c.pack.id)).toEqual(['concern-tenant-isolation'])
    expect(decided.state).toEqual({ scope, decided: ['concern-backup-recovery', 'concern-tenant-isolation', 'concern-accessibility'] })
    // An answer the AI cannot give is no proposal.
    expect(readHubProposal('no JSON here', PACKS)).toEqual({ scope: [], packs: [], answers: [] })
  })

  it('an AI answer other than the default stands only on the description\'s own words, never on the model\'s size (Hub check answers rest on the description)', () => {
    const description = 'Readers reserve a book online and pick it up in the shop. About 200 reservations a day, one shop.'
    const proposal = readHubProposal(JSON.stringify({
      scope: [
        { group: 'ux', key: 'USERS', answer: 'consumers', because: 'Readers reserve a book online' },
        { group: 'security', key: 'TENANCY', answer: 'shared', because: '112 nodes and 115 relations imply several organisations' },
        { group: 'operability', key: 'TENANCY', answer: 'one', because: 'nothing says otherwise' },
        { group: 'security', key: 'TENANCY', answer: 'shared', because: 'quoted: "one shop"' },
      ],
      answers: [
        { pack: 'concern-backup-recovery', key: 'LEVEL', answer: 'all', because: 'the model has a database' },
        { pack: 'concern-tenant-isolation', key: 'LEVEL', answer: 'some', because: 'x' },
      ],
    }), PACKS, description)
    // Quoted, word for word: kept. The model's size: dropped. The default needs no words. A quote of words
    // that are the description's stands, whichever answer it is given for: the person sees it and its words.
    expect(proposal.scope.map((a) => `${a.group}:${a.answer}`)).toEqual(['ux:consumers', 'operability:one', 'security:shared'])
    expect(proposal.answers.map((a) => `${a.pack}:${a.answer}`)).toEqual(['concern-tenant-isolation:some'])
    // A default kept on the AI's own reasoning shows no reason as the description's words.
    expect(proposal.scope.find((a) => a.group === 'operability')).toMatchObject({ answer: 'one', because: undefined })
    // One word is no quote.
    expect(restsOnDescription(description, '"shop"')).toBe(false)
    expect(restsOnDescription(description, '“one shop”, so small')).toBe(true)
  })
})

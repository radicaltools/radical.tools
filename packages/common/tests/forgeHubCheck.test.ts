import { describe, expect, it } from 'vitest'
import {
  buildHubCheckPrompt, CONCERNS_QUESTION_ID, decideHubCheck, emptyHubCheckState, groupsToAsk, hubCandidates, hubCheckQuestions,
  concernAnswersOf, hubCheckFollows, pickedByRules, planHubCheck, readHubProposal, rescopedChoice, restsOnDescription, scopeOfForm,
} from '../src/ai/forge'
import type { ConcernPack } from '../src/concerns'
import { builtInGovernanceMetamodel } from '../src/metamodel'
import type { C4Node, C4Relation } from '../src/c4'
import type { ScopeQuestion } from '../src/concernScope'

const TENANCY: ScopeQuestion = { key: 'TENANCY', label: 'How many organisations?', default: 'one', options: [{ value: 'one', label: 'one organisation', description: 'one' }, { value: 'shared', label: 'several, sharing', description: 'several' }] }
const USERS: ScopeQuestion = { key: 'USERS', label: 'Who uses its screens?', default: 'staff', options: [{ value: 'staff', label: 'our staff', description: 's' }, { value: 'consumers', label: 'customers or the public', description: 'c' }] }
const PROFILE = [TENANCY, USERS]
const pack = (id: string, name: string, group: string, when: Array<Record<string, string[]>> | undefined, trigger: string): ConcernPack => ({
  id, name, description: `${name}.`,
  concern: { id: id.replace(/^concern-/, ''), trigger, applyTo: 'target', why: `${name} matters.`, group, scope: { group: 'project', questions: PROFILE, ...(when ? { when } : {}) } },
  templateParams: [{ key: 'LEVEL', label: 'How far?', defaultValue: 'some', options: [{ value: 'some', label: 'some' }, { value: 'all', label: 'all' }] }],
})
const ON_DB = 'LIST NODES WHERE type = "database"'
const ON_WEB = 'LIST RELATIONS WHERE source.type = "person" AND target.type = "webapp"'
const PACKS = [
  pack('concern-backup-recovery', 'Backup', 'data', undefined, ON_DB),
  pack('concern-tenant-isolation', 'Tenant isolation', 'security', [{ TENANCY: ['shared'] }], ON_DB),
  pack('concern-accessibility', 'Accessibility', 'interface', [{ USERS: ['consumers'] }], ON_WEB),
  pack('concern-authentication', 'Authentication', 'security', undefined, ON_WEB),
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
    // The profile is asked once for all the packs, and not when check.json has it.
    expect(groupsToAsk(PACKS, emptyHubCheckState()).map((g) => [g.group, g.name, g.questions.map((q) => q.key)])).toEqual([['project', 'Project profile', ['TENANCY', 'USERS']]])
    expect(groupsToAsk(PACKS, emptyHubCheckState({ TENANCY: 'one', USERS: 'staff' }))).toEqual([])
    // With a profile, a pack it switches off does not wake.
    const known = planHubCheck(PACKS, nodes, none, mm, emptyHubCheckState({ TENANCY: 'one', USERS: 'staff' }))
    expect(known.woken.map((w) => w.pack.id)).toEqual(['concern-backup-recovery'])
    expect(known.others.map((p) => p.id)).toContain('concern-tenant-isolation')

    const prompt = buildHubCheckPrompt('A bookshop with one shop.', 'Domain model', plan, emptyHubCheckState(), '(the model)', 'json')
    expect(prompt).toContain('Packs the model raises (their trigger finds elements no decision settles):')
    expect(prompt).toContain('- concern-tenant-isolation | Tenant isolation (Security): Tenant isolation. Open for: "Orders DB".')
    expect(prompt).toContain('  - TENANCY: How many organisations? [one = one organisation: one; shared = several, sharing: several] (default one)')
    expect(prompt).toContain('Other packs of the Hub, whose triggers do not fire on the model yet')
    expect(prompt).toContain('- concern-accessibility | Accessibility (API & Interface): Accessibility.')
    expect(prompt).toContain('Answer with JSON only:')
    expect(buildHubCheckPrompt('A bookshop.', 'Domain model', plan, emptyHubCheckState(), '', 'ask')).toContain('Call forge_hub_check again with scope')
  })

  it('the project profile checks the packs, the AI\'s proposals included, and a changed answer switches only the packs it is about (Hub check picks by the project profile)', () => {
    const plan = planHubCheck(PACKS, nodes, none, mm, emptyHubCheckState())
    const proposal = readHubProposal(JSON.stringify({
      scope: [{ group: 'project', key: 'TENANCY', answer: 'one', because: 'one shop' }],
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
      'scope:project:TENANCY', 'scope:project:USERS', CONCERNS_QUESTION_ID,
      'concern:concern-backup-recovery:LEVEL', 'concern:concern-tenant-isolation:LEVEL', 'concern:concern-accessibility:LEVEL',
    ])
    expect(questions[0]).toMatchObject({ question: 'Project profile — How many organisations?', defaultOption: 'one organisation', fromDescription: 'one shop' })
    // Checked to begin with: what the rules pick for the answers the questions start at.
    const choice = questions.find((q) => q.id === CONCERNS_QUESTION_ID)!
    expect(choice.options).toEqual(['Backup', 'Tenant isolation', 'Accessibility'])
    expect(choice.defaultOptions).toEqual(['Backup'])
    expect(questions.find((q) => q.id === 'concern:concern-backup-recovery:LEVEL')).toMatchObject({ defaultOption: 'all', fromDescription: 'every order kept' })

    // Readers are the public: Accessibility is switched on; what the person
    // checked and unchecked by hand stays.
    const before: Record<string, string | string[]> = { [CONCERNS_QUESTION_ID]: ['Tenant isolation'] }
    const answers: Record<string, string | string[]> = { ...before, 'scope:project:USERS': 'customers or the public' }
    expect(rescopedChoice(candidates, questions, answers, before, emptyHubCheckState())).toEqual(['Tenant isolation', 'Accessibility'])
    expect(rescopedChoice(candidates, questions, { ...before, [CONCERNS_QUESTION_ID]: ['Backup', 'Accessibility'] }, answers, emptyHubCheckState())).toEqual(['Backup'])
    const scope = scopeOfForm(questions, answers, candidates, emptyHubCheckState())
    expect(scope).toEqual({ project: { TENANCY: 'one', USERS: 'consumers' } })
    expect(pickedByRules(candidates, scope).map((c) => c.pack.id)).toEqual(['concern-backup-recovery', 'concern-accessibility'])

    // Confirmed: the kept ones come in. A woken pack that is on and left out is
    // recorded; one the profile switches off is not, unless the profile cannot
    // be kept with the model; a proposed one left out is only decided.
    const decided = decideHubCheck(candidates, ['concern-backup-recovery'], scope, emptyHubCheckState())
    expect(decided.bring.map((c) => c.pack.id)).toEqual(['concern-backup-recovery'])
    expect(decided.notNeeded).toEqual([])
    expect(decided.state).toEqual({ scope, decided: ['concern-backup-recovery', 'concern-tenant-isolation', 'concern-accessibility'] })
    expect(decideHubCheck(candidates, [], scope, emptyHubCheckState()).notNeeded.map((c) => c.pack.id)).toEqual(['concern-backup-recovery'])
    expect(decideHubCheck(candidates, [], scope, emptyHubCheckState(), false).notNeeded.map((c) => c.pack.id)).toEqual(['concern-backup-recovery', 'concern-tenant-isolation'])
    // An answer the AI cannot give is no proposal.
    expect(readHubProposal('no JSON here', PACKS)).toEqual({ scope: [], packs: [], answers: [] })
  })

  it('an empty place is a text field: the description\'s words to begin with, or empty, and what is typed is the answer (Stack asked in Forge)', () => {
    const stack: ConcernPack = { ...pack('concern-stack', 'Stack', 'delivery', undefined, ON_DB), templateParams: [
      { key: 'STACK', label: 'What is it built on?', hint: 'Your languages', blank: 'not chosen yet' }, { key: 'WHY', label: 'Why?', hint: 'What decided it', blank: 'not written down yet' },
    ] }
    const plan = planHubCheck([stack], nodes, none, mm, emptyHubCheckState())
    const description = 'A bookshop, written in Elixir with SQLite, for one shop.'
    expect(buildHubCheckPrompt(description, 'Domain model', plan, emptyHubCheckState(), '(the model)', 'json')).toContain('the user\'s own words, never yours')
    const ask = (answers: unknown[]) => hubCheckQuestions(hubCandidates(plan, readHubProposal(JSON.stringify({ answers }), [stack], description)), emptyHubCheckState(), readHubProposal(JSON.stringify({ answers }), [stack], description))
      .filter((q) => q.id.startsWith('concern:'))
    const [what, why] = ask([
      { pack: 'concern-stack', key: 'STACK', answer: 'Elixir, SQLite', because: 'written in Elixir with SQLite' },
      { pack: 'concern-stack', key: 'WHY', answer: 'it scales well', because: 'a popular choice' },
    ])
    expect(what).toMatchObject({ kind: 'text', defaultOption: 'Elixir, SQLite', fromDescription: 'written in Elixir with SQLite' })
    // A reason the description does not give is the AI's own: dropped.
    expect(why.kind).toBe('text')
    expect(why.defaultOption).toBeUndefined()
    expect(concernAnswersOf(stack, { [what.id]: ' Elixir, SQLite ', [why.id]: '' })).toEqual({ STACK: 'Elixir, SQLite' })
  })

  it('an AI answer other than the default stands only on the description\'s own words, never on the model\'s size (Hub check answers rest on the description)', () => {
    const description = 'Readers reserve a book online and pick it up in the shop. About 200 reservations a day, one shop.'
    const proposal = readHubProposal(JSON.stringify({
      scope: [
        { group: 'project', key: 'USERS', answer: 'consumers', because: 'Readers reserve a book online' },
        { group: 'project', key: 'TENANCY', answer: 'shared', because: '112 nodes and 115 relations imply several organisations' },
        { group: 'project', key: 'TENANCY', answer: 'one', because: 'nothing says otherwise' },
        { group: 'project', key: 'TENANCY', answer: 'shared', because: 'quoted: "one shop"' },
      ],
      answers: [
        { pack: 'concern-backup-recovery', key: 'LEVEL', answer: 'all', because: 'the model has a database' },
        { pack: 'concern-tenant-isolation', key: 'LEVEL', answer: 'some', because: 'x' },
      ],
    }), PACKS, description)
    // Quoted, word for word: kept. The model's size: dropped. The default needs no words. A quote of words
    // that are the description's stands, whichever answer it is given for: the person sees it and its words.
    expect(proposal.scope.map((a) => a.answer)).toEqual(['consumers', 'one', 'shared'])
    expect(proposal.answers.map((a) => `${a.pack}:${a.answer}`)).toEqual(['concern-tenant-isolation:some'])
    // A default kept on the AI's own reasoning shows no reason as the description's words.
    expect(proposal.scope.find((a) => a.answer === 'one')).toMatchObject({ answer: 'one', because: undefined })
    // One word is no quote.
    expect(restsOnDescription(description, '"shop"')).toBe(false)
    expect(restsOnDescription(description, '“one shop”, so small')).toBe(true)
  })

  it('an answer about people that asks for more than the default stands as a guess; the size does not, nor one that asks for less (Personal data guessed, not quoted)', () => {
    const description = 'Readers reserve a book online and pick it up in the shop. About 200 reservations a day, one shop.'
    const option = (value: string) => ({ value, label: `the ${value} one`, description: value })
    const questions: ScopeQuestion[] = [
      { key: 'SIZE', label: 'How large?', default: 'small', options: ['small', 'team'].map(option) },
      { key: 'USERS', label: 'Who uses it?', default: 'staff', guess: true, options: ['makers', 'staff', 'public'].map(option) },
      { key: 'DATA', label: 'What about people?', default: 'none', guess: true, options: ['none', 'personal'].map(option) },
    ]
    const base = pack('concern-personal-data', 'Personal data', 'data', [{ DATA: ['personal'] }], ON_DB)
    const packs: ConcernPack[] = [{ ...base, concern: { ...base.concern, scope: { ...base.concern.scope!, questions } } }]
    const plan = planHubCheck(packs, nodes, none, mm, emptyHubCheckState())
    const start = (scope: unknown[]) => {
      const proposal = readHubProposal(JSON.stringify({ scope: scope.map((a) => ({ group: 'project', ...(a as object) })) }), packs, description)
      return hubCheckQuestions(hubCandidates({ woken: [{ pack: packs[0], openFor: ['db'], labels: [] }], others: [] }, proposal), emptyHubCheckState(), proposal)
    }
    const guessed = start([
      { key: 'SIZE', answer: 'team', because: 'the model is large' },
      { key: 'USERS', answer: 'makers', because: 'nobody else is named' },
      { key: 'DATA', answer: 'personal', because: 'readers\' names must be kept' },
    ])
    expect(guessed.slice(0, 3).map((q) => [q.defaultOption, q.guess])).toEqual([['the small one', undefined], ['the staff one', undefined], ['the personal one', 'readers\' names must be kept']])
    expect(guessed[2].fromDescription).toBeUndefined()
    // The pack the guess switches on is checked.
    expect(guessed.find((q) => q.id === CONCERNS_QUESTION_ID)!.defaultOptions).toEqual(['Personal data'])
    // Quoted, it is the description's answer; without a reason it is nothing.
    expect(start([{ key: 'USERS', answer: 'public', because: 'Readers reserve a book online' }])[1]).toMatchObject({ defaultOption: 'the public one', fromDescription: 'Readers reserve a book online' })
    expect(start([{ key: 'DATA', answer: 'personal' }])[2].defaultOption).toBe('the none one')
    // A reason that is no text costs that answer alone.
    expect(start([{ key: 'DATA', answer: 'personal', because: ['a', 'b'] }, { key: 'USERS', answer: 'public', because: 'Readers reserve a book online' }]).slice(1, 3).map((q) => q.defaultOption)).toEqual(['the public one', 'the none one'])
    // The AI is told which questions take a guess, in Studio and over MCP.
    for (const mode of ['json', 'ask'] as const) expect(buildHubCheckPrompt(description, 'Mockups', { ...plan, others: packs }, emptyHubCheckState(), '', mode)).toContain('USERS and DATA: answer for everyone it concerns')
  })
})

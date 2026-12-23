import { describe, expect, it } from 'vitest'
import type { C4Node, C4Relation } from '../src/c4'
import { docToConcept, type HubConcept, type HubRadicalDoc, type TemplateParam } from '../src/hubFormat'
import { builtInC4Metamodel, builtInGovernanceMetamodel } from '../src/metamodel'
import { answersProblem, buildConcernInsert, concernPackProblems, CONCERN_GROUPS, coverWithDecision, decisionText, metamodelProblem } from '../src/concerns'

const option = (value: string, description = `Pick ${value} when it fits.`) => ({ value, label: value, description })
const question = (key: string): TemplateParam => ({ key, label: `${key}?`, defaultValue: 'a', options: [option('a'), option('b')] })
const SIZE = { key: 'SIZE', label: 'How large?', default: 'small', options: [{ value: 'small', label: 'small', description: 's' }, { value: 'large', label: 'large', description: 'l' }] }

/** A pack that meets the standard: one decision, one rule, one question. */
const good = (): HubRadicalDoc => ({
  hub: {
    id: 'concern-x', category: 'concern', name: 'X', description: 'We do a.', tags: [],
    concern: { id: 'x', trigger: 'LIST NODES WHERE type = "webapp"', why: 'w', group: 'data', scope: { group: 'project', questions: [SIZE], when: [{ SIZE: ['large'] }] } },
    templateParams: [question('A')],
    sources: [{ title: 'One', url: 'https://example.org/1' }],
  },
  nodes: [
    { id: 'adr', type: 'adr', label: 'X', concern: 'x', decision: 'We do {{A}}.', x: 0, y: 0 },
    { id: 'ff', type: 'fitness-fn', label: 'F', description: 'It holds.\n\nMeasured by: A test tries it.', x: 300, y: 0 },
  ],
  relations: [{ id: '1', relationType: 'implements', sourceId: 'ff', targetId: 'adr' }],
}) as unknown as HubRadicalDoc

describe('concernPackProblems', () => {
  it('passes a pack that meets the standard', () => {
    expect(concernPackProblems(good())).toEqual([])
    expect(CONCERN_GROUPS.map((g) => g.id)).toEqual(['delivery', 'security', 'data', 'operations', 'interface'])
  })

  it('names each way a pack falls below the standard', () => {
    const doc = good()
    doc.hub.concern!.group = 'quality'
    doc.hub.concern!.scope = undefined
    doc.hub.templateParams = [question('A'), { ...question('B'), options: [option('a'), option('b', ' ')] }, question('C')]
    doc.hub.sources = [{ title: 'One', url: 'example.org' }]
    doc.nodes[0].decision = `We do {{A}}, {{B}} and {{C}}. ${'Long. '.repeat(60)}`
    doc.nodes[1].description = 'Checked somehow.'
    doc.nodes.push({ id: 'req', type: 'requirement', label: 'R' }, { id: 'adr2', type: 'adr', label: 'Second', concern: 'y' }, { id: 'loose', type: 'fitness-fn', label: 'L', description: 'x\n\nMeasured by: y' })
    expect(concernPackProblems(doc)).toEqual(expect.arrayContaining([
      expect.stringContaining('hub.concern.group must be one of delivery, security, data'),
      expect.stringContaining('hub.concern.scope is missing'),
      'a concern pack asks at most 2 questions (it asks 3)',
      'question B: option "b" does not say what it means and when to pick it',
      'source "One" needs a title and an http(s) link',
      'node "req" is a requirement: a pack holds a decision and the fitness functions that check it',
      'a concern pack holds one decision (it holds 2)',
      'ADR "adr2" is not marked with the concern "x"',
      expect.stringMatching(/^ADR "adr": the decision has \d+ characters, over 320$/),
      'fitness function "ff" does not say how it is measured (a "Measured by:" paragraph in its description)',
      'fitness function "loose" implements no ADR of the pack',
    ]))
    doc.hub.sources = []
    expect(concernPackProblems(doc)).toContain('a concern pack names a source')
  })

  it('takes a question with a default or with an empty place that says what belongs there, and no other', () => {
    const problems = (q: object): string[] => {
      const doc = good()
      doc.hub.templateParams = [{ key: 'A', label: 'What?', ...q }]
      doc.nodes[0].decision = 'We do {{A}}.'
      return concernPackProblems(doc).filter((p) => p.startsWith('question'))
    }
    expect(problems({ defaultValue: '5' })).toEqual([])
    expect(problems({ blank: 'not chosen yet', hint: 'Yours' })).toEqual([])
    const doc = good()
    doc.hub.templateParams = Array.from({ length: 8 }, (_, i) => ({ key: `P${i}`, label: 'What?', blank: 'not chosen yet', hint: 'Yours' }))
    expect(concernPackProblems(doc)).toContain('a concern pack has at most 7 empty places (it has 8)')
    expect(concernPackProblems(doc).filter((p) => p.includes('asks at most'))).toEqual([])
    expect(problems({})).toEqual(['question A has neither a default nor what its empty place reads (blank)'])
    expect(problems({ blank: 'not chosen yet', defaultValue: 'ours' })).toEqual([
      'question A: an empty place (blank) has no default and no options', 'question A: an empty place (blank) says in its hint what belongs there',
    ])
  })

  it('refuses a pack with more than three rules for any answers, and one with none (Oversized pack refused)', () => {
    const doc = good()
    const rule = (id: string, when?: Record<string, string[]>) => {
      doc.nodes.push({ id, type: 'fitness-fn', label: id, description: 'It holds.\n\nMeasured by: A test.', ...(when ? { hubWhen: when } : {}) })
      doc.relations!.push({ id: `r-${id}`, relationType: 'implements', sourceId: id, targetId: 'adr' })
    }
    rule('f2'); rule('f3')
    // Two rules for one answer and its other: three for either.
    doc.nodes[2].hubWhen = { A: ['a'] }
    rule('f4', { A: ['b'] })
    expect(concernPackProblems(doc)).toEqual([])
    rule('f5')
    expect(concernPackProblems(doc)).toEqual(['a concern pack holds at most 3 rules for any answers (it holds 4)'])
    const bare = good()
    bare.nodes[1].hubWhen = { A: ['a'] }
    expect(concernPackProblems(bare)).toEqual(['a concern pack holds a rule for any answers'])
    const long = good()
    long.nodes[1].label = 'z'.repeat(29)
    long.nodes[1].description = `${'x'.repeat(261)}\n\nMeasured by: ${'y'.repeat(421)}`
    expect(concernPackProblems(long)).toEqual([
      'node "ff": the label has 29 characters, over 28, and is cut off on the canvas',
      'fitness function "ff": the rule has 261 characters, over 260',
      'fitness function "ff": how it is measured takes 421 characters, over 420',
    ])
  })

  it('names what is wrong in the texts and across the answers', () => {
    const doc = good()
    doc.hub.templateParams = [
      { ...question('A'), options: [option('a', 'Pick it when {{NUM}} is small.'), { ...option('b'), label: 'b of {{NUM}}' }] },
      { key: 'NUM', label: 'How many?', defaultValue: '5' },
    ]
    doc.nodes[0].decision = 'We do it {{ZZZ}} times.'
    expect(concernPackProblems(doc)).toEqual(expect.arrayContaining([
      'node "adr" decision: {{ZZZ}} names no question of the pack',
      'question NUM: no text uses {{NUM}}',
      'question A decides nothing: no text uses {{A}} and no element is imported for an answer',
      'question A: option "b" has {{…}} in its label; a label fills the texts and is not filled itself',
      'question A: option "a" has {{…}} in its description; the wizard shows it as written',
    ]))
  })
})

describe('buildConcernInsert', () => {
  // F-0008: bound to an element inside a container, the view listed the
  // element without a position and placed its container without listing
  // it: Studio laid the view out again the first time it was opened.
  it('the pack\'s view lists and places each bound element with what holds it, on the left of the pack', () => {
    const box = { width: 200, height: 100 }
    const nodes: Record<string, C4Node> = Object.fromEntries(([
      { id: 'user', type: 'person', label: 'Customer', x: 0, y: 0, ...box },
      { id: 'shop', type: 'system', label: 'Shop', x: 400, y: 0, width: 700, height: 400 },
      { id: 'api', type: 'container', label: 'API', parentId: 'shop', x: 40, y: 60, width: 400, height: 300 },
      { id: 'orders', type: 'component', label: 'Orders', parentId: 'api', x: 30, y: 50, ...box },
      { id: 'web', type: 'webapp', label: 'Web', parentId: 'shop', x: 480, y: 60, ...box },
    ] as C4Node[]).map((n) => [n.id, n]))
    const concept: HubConcept = {
      id: 'concern-x', category: 'concern', name: 'X', description: 'd', tags: [],
      concern: { id: 'x', trigger: 'LIST NODES WHERE type = "webapp"', why: 'w', group: 'data' },
      nodes: [
        { id: 'need', type: 'need', label: 'N', x: 0, y: 0 },
        { id: 'req', type: 'requirement', label: 'R', x: 300, y: 0 },
        { id: 'adr', type: 'adr', label: 'D', concern: 'x', x: 600, y: 0 },
      ],
      relations: [{ id: '1', relationType: 'derives', sourceId: 'req', targetId: 'need' }],
    }
    let n = 0
    const insert = buildConcernInsert(concept, {
      answers: {}, elements: [nodes.web, nodes.orders, nodes.user], nodes, metamodel: builtInGovernanceMetamodel(),
      today: '2026-10-22', newId: () => `id${++n}`, place: () => ({ x: 2000, y: 2000 }),
    })
    const view = insert.views[0]
    expect([...view.nodeIds].sort()).toEqual([...Object.keys(insert.nodes), 'api', 'orders', 'shop', 'user', 'web'].sort())
    expect(Object.keys(view.positions).sort()).toEqual([...view.nodeIds].sort())
    // Inside a container, where the model has it; the outermost on the left.
    expect(view.positions.web).toEqual({ x: 480, y: 60, ...box })
    expect(view.positions.api).toEqual({ x: 40, y: 60, width: 400, height: 300 })
    expect(view.positions.orders).toEqual({ x: 30, y: 50, ...box })
    const packLeft = Math.min(...Object.keys(insert.nodes).map((id) => view.positions[id].x))
    for (const id of ['shop', 'user']) expect(view.positions[id].x + view.positions[id].width).toBeLessThan(packLeft)
  })

  // F-0009: Studio brought a pack into a model on the C4 metamodel, whose
  // validation then flagged all it brought; the MCP server refused it.
  it('refuses a pack the model\'s metamodel cannot hold, saying which types it lacks', () => {
    const concept: HubConcept = {
      id: 'concern-x', category: 'concern', name: 'X', description: 'd', tags: [],
      concern: { id: 'x', trigger: 'LIST NODES WHERE type = "webapp"', why: 'w', group: 'data' },
      nodes: [{ id: 'need', type: 'need', label: 'N', x: 0, y: 0 }, { id: 'adr', type: 'adr', label: 'D', concern: 'x', x: 300, y: 0 }],
      relations: [],
    }
    const options = { answers: {}, elements: [], today: '2026-10-22', newId: () => 'id', place: () => ({ x: 0, y: 0 }) }
    expect(() => buildConcernInsert(concept, { ...options, metamodel: builtInC4Metamodel() }))
      .toThrow('the metamodel "C4 (built-in)" has no type need, adr, nor relation constrains, which the pack brings: it needs one that holds decisions and requirements, such as Radical')
    expect(metamodelProblem(concept, builtInGovernanceMetamodel())).toBeNull()
    expect(metamodelProblem(concept, undefined)).toBeNull()
  })
})

describe('coverWithDecision', () => {
  it('a decision the model has covers an element made later, its rules with it (Decision covers a new element)', () => {
    const el = (id: string, type: string, extra: Record<string, unknown> = {}): C4Node => ({ id, type, label: id, x: 0, y: 0, width: 1, height: 1, collapsed: false, ...extra }) as unknown as C4Node
    const link = (id: string, sourceId: string, targetId: string, relationType: string): C4Relation => ({ id, sourceId, targetId, relationType }) as unknown as C4Relation
    const pack = { concern: { id: 'authorization' } } as unknown as Parameters<typeof coverWithDecision>[0]
    const model = (adr: Record<string, unknown>): Record<string, C4Node> => Object.fromEntries([el('api', 'container'), el('web', 'webapp'), el('rule', 'fitness-fn'), el('adr', 'adr', adr)].map((n) => [n.id, n]))
    const relations = Object.fromEntries([link('1', 'rule', 'adr', 'implements'), link('2', 'adr', 'api', 'constrains'), link('3', 'rule', 'api', 'constrains')].map((r) => [r.id, r]))
    const covered = coverWithDecision(pack, ['api', 'web'], model({ concern: 'authorization', status: 'accepted' }), relations)
    expect(covered!.adr.id).toBe('adr')
    expect(covered!.relations).toEqual([
      { sourceId: 'adr', targetId: 'web', relationType: 'constrains' },
      { sourceId: 'rule', targetId: 'web', relationType: 'constrains' },
    ])
    expect(coverWithDecision(pack, ['web'], model({ concern: 'authorization', status: 'proposed' }), relations)).toBeNull()
    expect(coverWithDecision(pack, ['web'], model({ concern: 'authorization, audit-trail', status: 'accepted' }), relations)).toBeNull()
    expect(coverWithDecision(pack, ['web'], model({ concern: 'authorization', status: 'accepted', concern_outcome: 'not-needed' }), relations)).toBeNull()
    // With answers of the person's own, only a decision that says the same.
    const decided = model({ concern: 'authorization', status: 'accepted', decision: 'We do a.' })
    expect(coverWithDecision(pack, ['web'], decided, relations, 'We do a.')!.rules).toEqual(['rule'])
    expect(coverWithDecision(pack, ['web'], decided, relations, 'We do b.')).toBeNull()
    expect(decisionText(docToConcept(good()), {})).toBe('We do a.')
    expect(decisionText(docToConcept(good()), { A: 'b' })).toBe('We do b.')
  })

  it('a question for a number takes a plain number, its unit in the text (A number with its unit refused)', () => {
    const asks = { templateParams: [{ key: 'SHARE', label: 'What share?', type: 'number' as const, defaultValue: '80' }] }
    for (const value of ['80%', '24h', '1,000', '-1', 'about 5']) expect(answersProblem(asks, { SHARE: value }), value).toContain(`"${value}" is not a plain number, which SHARE asks for`)
    for (const value of ['80', '99.9', '']) expect(answersProblem(asks, { SHARE: value }), value).toBeNull()
  })
})

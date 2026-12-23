/**
 * Embedded Hub viewer — pure helpers.
 *
 *   - conceptToDiagramData: hub concept → self-contained DiagramData
 *     (ids preserved, governance metamodel, synthetic wiki/table views,
 *     template defaults substituted, dangling parents/relations dropped)
 *   - defaultViewKind: single governance element → wiki, bundles → canvas
 *   - conceptViewsToDiagram: concept views kept in the viewer / remapped on import
 *   - parseHubHash / formatHubHash round-trip
 */
import { describe, it, expect } from 'vitest'
import { summarize } from '@radical/common/hubFormat'
import {
  answerDelta,
  answeredConcept,
  conceptToDiagramData,
  defaultAnswers,
  defaultViewKind,
  kindForViewId,
  substituteTemplateDefaults,
  HUB_WIKI_VIEW_ID,
  HUB_TABLE_VIEW_ID,
  HUB_READ_VIEW_ID,
  viewKindsOf,
} from '../src/conceptToDiagram'
import { packPage } from '../src/pageText'
import { parseHubHash, formatHubHash, studioImportUrl } from '../src/hubRoute'
import type { HubConcept } from '@radical/common/hubFormat'
import { conceptViewsToDiagram } from '@radical/ui/viewer'

const requirement: HubConcept = {
  id: 'req-api-response-time',
  category: 'requirement',
  name: 'API response time',
  description: 'p95 latency budget',
  tags: ['performance'],
  templateParams: [
    { key: 'ENDPOINT', label: 'Endpoint', defaultValue: '/orders' },
    { key: 'LATENCY_MS', label: 'Latency', hint: '250' },
    { key: 'OWNER', label: 'Owner' },
  ],
  nodes: [
    {
      id: 'req-1', type: 'requirement', label: 'Latency of {{ENDPOINT}}',
      ears_type: 'event-driven', trigger: 'a request hits {{ENDPOINT}}',
      action: 'respond within {{LATENCY_MS}} ms (owner: {{OWNER}})',
      templateParams: [{ key: 'ENDPOINT', label: 'Endpoint' }],
    },
  ],
}

const pattern: HubConcept = {
  id: 'pattern-cqrs',
  category: 'pattern',
  name: 'CQRS',
  description: 'Split reads and writes',
  tags: [],
  nodes: [
    { id: 'sys', type: 'system', label: 'Shop', x: 0, y: 0, width: 360, height: 260 },
    { id: 'cmd', type: 'container', label: 'Command side', parentId: 'sys', x: 20, y: 60 },
    { id: 'orphan', type: 'container', label: 'Orphan', parentId: 'missing' },
  ],
  relations: [
    { id: 'r1', sourceId: 'cmd', targetId: 'sys', label: 'writes to {{X}}' },
    { sourceId: 'cmd', targetId: 'ghost' },
  ],
}

describe('conceptToDiagramData', () => {
  it('keeps ids, attaches governance metamodel and synthetic views', () => {
    const data = conceptToDiagramData(requirement)
    expect(data.nodes.map((n) => n.id)).toEqual(['req-1'])
    expect(data.metamodel?.id).toBe('c4-ddd-governance-builtin')
    const kinds = Object.fromEntries((data.views ?? []).map((v) => [v.id, v.kind]))
    expect(kinds).toEqual({ [HUB_WIKI_VIEW_ID]: 'wiki', [HUB_TABLE_VIEW_ID]: 'table' })
    const wiki = data.views!.find((v) => v.id === HUB_WIKI_VIEW_ID)!
    expect(wiki.nodeIds).toEqual(['req-1'])
    expect(wiki.wikiFocusId).toBe('req-1')
  })

  it('fills in template defaults as plain text, and leaves unresolved keys visible', () => {
    const data = conceptToDiagramData(requirement)
    const n = data.nodes[0] as unknown as Record<string, unknown>
    expect(n.label).toBe('Latency of /orders')
    expect(n.trigger).toBe('a request hits /orders')
    expect(n.action).toBe('respond within 250 ms (owner: {{OWNER}})')
    expect(n.ears_type).toBe('event-driven')
    expect('templateParams' in n).toBe(false)
  })

  it('fills geometry defaults from NODE_SIZES and drops dangling refs', () => {
    const data = conceptToDiagramData(pattern)
    const cmd = data.nodes.find((n) => n.id === 'cmd')!
    expect(cmd.parentId).toBe('sys')
    expect(cmd.width).toBeGreaterThan(0)
    expect(cmd.height).toBeGreaterThan(0)
    expect(cmd.collapsed).toBe(false)
    const orphan = data.nodes.find((n) => n.id === 'orphan')!
    expect(orphan.parentId).toBeUndefined()
    expect(data.relations).toHaveLength(1)
    expect(data.relations[0]).toMatchObject({ id: 'r1', sourceId: 'cmd', targetId: 'sys', label: 'writes to {{X}}' })
  })
})

describe('defaultViewKind', () => {
  it('opens single governance elements in wiki, bundles on canvas', () => {
    expect(defaultViewKind(requirement)).toBe('wiki')
    expect(defaultViewKind(pattern)).toBe('canvas')
    expect(defaultViewKind({ ...requirement, category: 'blueprint' })).toBe('canvas')
    expect(defaultViewKind({ ...pattern, category: 'concern' })).toBe('read')
    // Only a pack has a page.
    expect(viewKindsOf(pattern)).toEqual(['canvas', 'wiki', 'table'])
    expect(kindForViewId(HUB_READ_VIEW_ID)).toBe('read')
  })
})

describe('substituteTemplateDefaults', () => {
  it('is a no-op without params', () => {
    expect(substituteTemplateDefaults('{{A}}', undefined)).toBe('{{A}}')
    expect(substituteTemplateDefaults('{{A}}', [])).toBe('{{A}}')
  })

  it('fills in a default as plain text, without the braces', () => {
    const params = [{ key: 'A', label: 'A', defaultValue: '42' }]
    expect(substituteTemplateDefaults('cap at {{A}} items', params)).toBe('cap at 42 items')
  })

  it('falls back to the hint when there is no defaultValue', () => {
    const params = [{ key: 'A', label: 'A', hint: 'e.g. 42' }]
    expect(substituteTemplateDefaults('cap at {{A}} items', params)).toBe('cap at e.g. 42 items')
  })

  it('leaves a key with neither default nor hint as the raw token', () => {
    const params = [{ key: 'A', label: 'A' }]
    expect(substituteTemplateDefaults('cap at {{A}} items', params)).toBe('cap at {{A}} items')
  })

  it('substitutes an explicit empty-string default instead of treating it as absent', () => {
    const params = [{ key: 'A', label: 'A', defaultValue: '' }]
    expect(substituteTemplateDefaults('suffix: {{A}}', params)).toBe('suffix: ')
  })
})

describe('hub route', () => {
  it('round-trips concept + view + filters', () => {
    const r = { browse: true, concept: 'req-a b', view: 'wiki' as const, category: 'requirement', tag: 'perf/latency' }
    const hash = formatHubHash(r)
    expect(hash).toBe('#/c/req-a%20b/v/wiki/cat/requirement/tag/perf%2Flatency')
    expect(parseHubHash(hash)).toEqual(r)
  })

  it('round-trips a named view in any mode', () => {
    const r = { browse: true, concept: 'bp-x', view: 'canvas' as const, namedView: 'view-flow-shopper' }
    const hash = formatHubHash(r)
    expect(hash).toBe('#/c/bp-x/v/canvas/cv/view-flow-shopper')
    expect(parseHubHash(hash)).toEqual(r)
    const wiki = { ...r, view: 'wiki' as const, namedView: 'view-wiki-governance' }
    expect(parseHubHash(formatHubHash(wiki))).toEqual(wiki)
    expect(formatHubHash({ concept: 'bp-x', namedView: 'v' })).toBe('#/c/bp-x')
  })

  it('omits view without a concept and ignores unknown view kinds', () => {
    expect(formatHubHash({ view: 'table', category: 'adr' })).toBe('#/cat/adr')
    expect(parseHubHash('#/c/x/v/bogus')).toEqual({ browse: true, concept: 'x' })
  })

  it('distinguishes landing (empty hash) from the bare catalogue (#/browse)', () => {
    expect(parseHubHash('')).toEqual({})
    expect(formatHubHash({})).toBe('')
    expect(formatHubHash({ browse: true })).toBe('#/browse')
    expect(parseHubHash('#/browse')).toEqual({ browse: true })
    expect(parseHubHash('#/browse/cat/adr')).toEqual({ browse: true, category: 'adr' })
  })

  it('builds the studio import deep link', () => {
    expect(studioImportUrl('https://studio.radical.tools', ['a', 'b'])).toBe('https://studio.radical.tools?hub=a%2Cb')
  })

  it('round-trips multi-value tag/status facets and a sort key', () => {
    const r = { browse: true, category: 'requirement', tag: 'security,performance', status: 'draft,proposed', sort: 'connections' as const }
    const hash = formatHubHash(r)
    expect(hash).toBe('#/cat/requirement/tag/security%2Cperformance/status/draft%2Cproposed/sort/connections')
    expect(parseHubHash(hash)).toEqual(r)
  })

  it('keeps the answers about the project in the link of the first page and of the catalogue, and hands them to Studio (Packs of a project found on the Hub)', () => {
    const profile = { SIZE: 'team', USERS: 'public' }
    expect(formatHubHash({ profile })).toBe('#/for/SIZE%3Ateam%2CUSERS%3Apublic')
    expect(parseHubHash('#/for/SIZE%3Ateam%2CUSERS%3Apublic')).toEqual({ profile })
    for (const r of [{ browse: true, profile }, { browse: true, category: 'data', profile }, { browse: true, concept: 'c', view: 'read' as const, profile }]) expect(parseHubHash(formatHubHash(r))).toEqual(r)
    expect(formatHubHash({ browse: true, profile })).toBe('#/browse/for/SIZE%3Ateam%2CUSERS%3Apublic')
    expect(parseHubHash('#/browse/for/nonsense')).toEqual({ browse: true })
    expect(studioImportUrl('https://studio.radical.tools', ['a'], profile)).toBe('https://studio.radical.tools?hub=a&profile=SIZE%3Ateam%2CUSERS%3Apublic')
  })

  it('ignores an unknown sort key', () => {
    expect(parseHubHash('#/sort/bogus')).toEqual({})
  })
})

describe('concept views', () => {
  const withViews: HubConcept = {
    ...pattern,
    sequences: [{ id: 's1', name: 'Write', relationIds: ['r1'] }],
    views: [
      { id: 'v-flow', name: 'Write flow', kind: 'dynamic', sequenceId: 's1', nodeIds: ['sys', 'cmd'],
        positions: { sys: { x: 5, y: 6, width: 360, height: 260 }, cmd: { x: 1, y: 2 } } },
      { id: 'v-wiki', name: 'Docs', kind: 'wiki', nodeIds: ['sys'], wikiFocusId: 'sys' },
      { id: 'v-matrix', name: 'Unsupported kind', kind: 'matrix', nodeIds: ['sys'] },
      { id: 'v-empty', name: 'Only ghosts', kind: 'static', nodeIds: ['ghost'] },
    ],
  }

  it('shows the concept\'s canvas and wiki views in the viewer, before the synthetic wiki / table, with complete positions only', () => {
    const views = conceptToDiagramData(withViews).views!
    expect(views.map((v) => v.id)).toEqual(['v-flow', 'v-wiki', HUB_WIKI_VIEW_ID, HUB_TABLE_VIEW_ID])
    expect(views[1]).toMatchObject({ kind: 'wiki', wikiFocusId: 'sys', nodeIds: ['sys'] })
    const byId = Object.fromEntries(views.map((v) => [v.id, v]))
    expect(kindForViewId('v-wiki', byId)).toBe('wiki')
    expect(kindForViewId('v-flow', byId)).toBe('canvas')
    expect(views[0]).toMatchObject({ kind: 'dynamic', sequenceId: 's1', nodeIds: ['sys', 'cmd'] })
    expect(views[0].positions).toEqual({ sys: { x: 5, y: 6, width: 360, height: 260 } })
  })

  it('remaps ids on import, drops unmapped elements and positions, and falls back to static without the sequence', () => {
    let n = 0
    const views = conceptViewsToDiagram(
      withViews.views,
      { node: (id) => (id === 'sys' ? 'new-sys' : undefined), relation: () => undefined, sequence: () => undefined },
      { newId: () => `id-${++n}`, namePrefix: 'CQRS' },
    )
    expect(views).toEqual([
      { id: 'id-1', name: 'CQRS — Write flow', kind: 'static', nodeIds: ['new-sys'], positions: {} },
      { id: 'id-2', name: 'CQRS — Docs', kind: 'wiki', nodeIds: ['new-sys'], positions: {}, wikiFocusId: 'new-sys' },
    ])
  })
})

describe('a concern pack\'s answers', () => {
  const pack: HubConcept = {
    id: 'concern-x', category: 'concern', name: 'X', description: 'x', tags: [],
    templateParams: [
      { key: 'MODE', label: 'Which mode?', defaultValue: 'a', options: [{ value: 'a', label: 'mode A' }, { value: 'b', label: 'mode B' }] },
      { key: 'LIMIT', label: 'Limit', defaultValue: '5' },
    ],
    nodes: [
      { id: 'need', type: 'need', label: 'Need' },
      { id: 'adr-a', type: 'adr', label: 'Use {{MODE}}', hubWhen: { MODE: ['a'] } },
      { id: 'adr-b', type: 'adr', label: 'Use {{MODE}} within {{LIMIT}}', hubWhen: { MODE: ['b'] } },
      { id: 'ff-b', type: 'fitness-fn', label: 'Check B', hubWhen: { MODE: ['b'] } },
    ],
    relations: [{ id: 'r', sourceId: 'ff-b', targetId: 'adr-b', relationType: 'implements' }],
  } as unknown as HubConcept

  it('opens on the defaults and keeps only what the answers pick, texts filled with them', () => {
    expect(defaultAnswers(pack)).toEqual({ MODE: 'a', LIMIT: '5' })
    const data = conceptToDiagramData(pack, { answers: { MODE: 'b' } })
    expect(data.nodes.map((n) => n.id).sort()).toEqual(['adr-b', 'ff-b', 'need'])
    expect(data.nodes.find((n) => n.id === 'adr-b')!.label).toBe('Use mode B within 5')
    expect(data.relations).toHaveLength(1)
    expect(answeredConcept(pack, { MODE: 'a' }).nodes.map((n) => n.id)).toEqual(['need', 'adr-a'])
    // A typed answer fills the texts too.
    expect(conceptToDiagramData(pack, { answers: { MODE: 'b', LIMIT: '9' } }).nodes.find((n) => n.id === 'adr-b')!.label).toBe('Use mode B within 9')
  })

  it('an empty place reads as not answered and the decision as proposed, until it is typed (Stack typed on the Hub)', () => {
    const open = { ...pack, templateParams: [{ key: 'STACK', label: 'Built on?', hint: 'Yours', blank: 'not chosen yet' }], nodes: [{ id: 'adr', type: 'adr', label: 'Stack', status: 'proposed', decision: 'Built on: {{STACK}}.' }], relations: [] } as unknown as HubConcept
    const adr = (answers?: Record<string, string>) => conceptToDiagramData(open, answers ? { answers } : {}).nodes[0]
    expect(defaultAnswers(open)).toEqual({ STACK: '' })
    expect(adr()).toMatchObject({ status: 'proposed', decision: 'Built on: not chosen yet.' })
    expect(adr(defaultAnswers(open))).toMatchObject({ status: 'proposed', decision: 'Built on: not chosen yet.' })
    expect(adr({ STACK: 'our stack' })).toMatchObject({ status: 'accepted', decision: 'Built on: our stack.' })
  })

  it('counts and draws an element that comes in two forms once, under one id', () => {
    const twins = { ...pack, nodes: [...pack.nodes, { id: 'ff-a', type: 'fitness-fn', label: 'Check B', hubWhen: { MODE: ['a'] } }], relations: [...pack.relations!, { id: 'r2', sourceId: 'ff-a', targetId: 'adr-a', relationType: 'implements' }] } as unknown as HubConcept
    expect(conceptToDiagramData(twins).nodes.map((n) => n.id)).toEqual(['need', 'adr-a', 'adr-b', 'ff-b'])
    expect(conceptToDiagramData(twins, { answers: { MODE: 'a' } }).nodes.map((n) => n.id)).toEqual(['need', 'adr-a', 'ff-b'])
    expect(conceptToDiagramData(twins, { answers: { MODE: 'a' } }).relations).toMatchObject([{ sourceId: 'ff-b', targetId: 'adr-a' }])
    expect(answerDelta(twins, { MODE: 'a' }, 'MODE', 'b')).toEqual({ added: 1, removed: 1 })
    expect(summarize({ hub: twins, nodes: twins.nodes }).nodeCount).toBe(4)
  })

  it('shows every variant without answers, and counts what another answer changes', () => {
    const every = conceptToDiagramData(pack).nodes
    expect(every).toHaveLength(4)
    // The default's words, not its key: "a" would read as part of the text.
    expect(every.find((n) => n.id === 'adr-a')!.label).toBe('Use mode A')
    expect(answerDelta(pack, { MODE: 'a' }, 'MODE', 'b')).toEqual({ added: 2, removed: 1 })
    expect(answerDelta(pack, { MODE: 'a' }, 'MODE', 'a')).toEqual({ added: 0, removed: 0 })
  })

  it('reads as one page: the decision, why, what it costs, and each rule with its condition and who checks it (Pack read on its page)', () => {
    const rule = (id: string, more: Record<string, unknown>) => ({ id, type: 'fitness-fn', label: id, description: `Rule ${id}, {{LIMIT}} at most.\n\nMeasured by: Count ${id}.`, cadence: 'triggered', trigger: 'nightly', ...more })
    const whole = { ...pack, relations: [], nodes: [
      { id: 'adr', type: 'adr', label: 'X', status: 'accepted', context: 'Because.', decision: 'We do {{MODE}}.', consequences: 'Work.' },
      rule('script', { metrics: 'x.count <= {{LIMIT}}' }),
      rule('sensor', { metrics: 'ci.checks >= 1\nreview(sensor) passed', measure: 'github-actions', max_age: '90d' }),
      rule('person', { metrics: 'review(person) passed', invocation: 'manual', every: '30d', trigger: undefined }),
      rule('test', { trigger: 'pull-request' }),
      rule('tool', { metrics: 'y == 0', description: 'No y.\n\nMeasured by: radical sense sarif <file> --metric y=findings.' }),
    ] } as unknown as HubConcept
    const page = packPage(whole, { MODE: 'b', LIMIT: '9' })
    expect(page).toMatchObject({ decision: 'We do mode B.', because: 'Because.', costs: 'Work.', proposed: false })
    expect(page.rules[0]).toEqual({ id: 'script', label: 'script', rule: 'Rule script, 9 at most.', conditions: ['x.count <= 9'], also: '', measured: 'Count script.', checkedBy: 'Your script, every night' })
    // A person's word is said in words, not as a condition to read.
    expect(page.rules.slice(1).map((r) => [r.conditions.join(), r.also])).toEqual([
      ['ci.checks >= 1', 'and a person has confirmed it in the last 90 days'],
      ['', 'a person has confirmed it in the last 30 days'],
      ['', 'the test bound to it passes'],
      ['y == 0', ''],
    ])
    expect(page.rules.slice(1).map((r) => r.checkedBy)).toEqual([
      "Radical's github-actions sensor, every night; and a person, every 90 days",
      'A person, every 30 days',
      'A test you write, on every pull request',
      'A tool that writes SARIF, or your script, every night',
    ])
  })

  it('opens on the answers the project profile proposes, the rest at their defaults', () => {
    const scoped = { ...pack, concern: { id: 'x', trigger: '', why: '', scope: { group: 'project', questions: [{ key: 'SIZE', label: 'Size?', default: 'small', options: [{ value: 'small', label: 's', description: 's' }, { value: 'team', label: 't', description: 't' }] }] }, scopeAnswers: [{ when: { SIZE: ['team'] }, answers: { MODE: 'b' } }] } } as unknown as HubConcept
    expect(defaultAnswers(scoped, { SIZE: 'team' })).toEqual({ MODE: 'b', LIMIT: '5' })
    expect(defaultAnswers(scoped, { SIZE: 'small' })).toEqual({ MODE: 'a', LIMIT: '5' })
    expect(defaultAnswers(scoped)).toEqual({ MODE: 'a', LIMIT: '5' })
  })

  // F-0137: an answer threw the wiki back to the pack's first page, also one
  // that changed nothing.
  it('keeps the wiki on its page and the table on its tab while that element stays in the pack', () => {
    const shown = Object.fromEntries(conceptToDiagramData(pack, { answers: { MODE: 'b' } }).views!.map((v) => [v.id, v]))
    shown[HUB_WIKI_VIEW_ID] = { ...shown[HUB_WIKI_VIEW_ID], wikiFocusId: 'ff-b', wikiPageMode: 'multi' }
    shown[HUB_TABLE_VIEW_ID] = { ...shown[HUB_TABLE_VIEW_ID], tableActiveTab: 'adr' }
    const view = (data: ReturnType<typeof conceptToDiagramData>, id: string) => data.views!.find((v) => v.id === id)
    const same = conceptToDiagramData(pack, { answers: { MODE: 'b' }, lookingAt: shown })
    expect(view(same, HUB_WIKI_VIEW_ID)).toMatchObject({ wikiFocusId: 'ff-b', wikiPageMode: 'multi' })
    expect(view(same, HUB_TABLE_VIEW_ID)).toMatchObject({ tableActiveTab: 'adr' })
    // An answer that takes the page's element out: the pack's first page.
    const other = conceptToDiagramData(pack, { answers: { MODE: 'a' }, lookingAt: shown })
    expect(view(other, HUB_WIKI_VIEW_ID)).toMatchObject({ wikiFocusId: 'need', wikiPageMode: 'multi' })
  })
})

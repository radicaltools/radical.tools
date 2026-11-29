import { describe, expect, it } from 'vitest'
import { askedParams, buildConcernInsert, concernPackProblems } from '../src/concerns'
import type { HubConcept, HubRadicalDoc, TemplateParam } from '../src/hubFormat'
import { builtInGovernanceMetamodel } from '../src/metamodel'

const DOWNTIME = { key: 'DOWNTIME', label: 'Down?', default: 'hours', options: [{ value: 'hours', label: 'hours', description: 'Back within hours.' }, { value: 'critical', label: 'critical', description: 'Back within an hour.' }] }
const TIER: TemplateParam = { key: 'TIER', label: 'Target?', defaultValue: '99.9', options: [{ value: '99.9', label: '99.9%' }, { value: '99.95', label: '99.95%' }] }
const ZONES: TemplateParam = { key: 'ZONES', label: 'Across zones?', defaultValue: 'zones', options: [{ value: 'zones', label: 'two zones' }, { value: 'regions', label: 'two regions' }], scopeWhen: { DOWNTIME: ['critical'] } }

const concept = (): HubConcept => ({
  id: 'concern-availability', name: 'Availability', description: 'Up as promised.', category: 'concern', tags: [],
  concern: { id: 'availability', trigger: 'LIST NODES WHERE type = "database"', why: 'w', group: 'operability', scope: { group: 'operability', questions: [DOWNTIME] } },
  templateParams: [TIER, ZONES],
  nodes: [
    { id: 'adr-target', type: 'adr', label: 'Target {{TIER}}', concern: 'availability', status: 'accepted', x: 0, y: 0 },
    { id: 'ff-target', type: 'fitness-fn', label: 'Target measured', x: 0, y: 0 },
    { id: 'adr-zones', type: 'adr', label: 'Redundant across {{ZONES}}', concern: 'availability', status: 'accepted', x: 0, y: 0, hubWhen: { ZONES: ['zones', 'regions'] } },
    { id: 'ff-zones', type: 'fitness-fn', label: 'Zone loss survived', x: 0, y: 0, hubWhen: { ZONES: ['zones', 'regions'] } },
  ],
  relations: [
    { id: 'r1', relationType: 'implements', sourceId: 'ff-target', targetId: 'adr-target' },
    { id: 'r2', relationType: 'implements', sourceId: 'ff-zones', targetId: 'adr-zones' },
  ],
})

const labels = (scope?: Record<string, string>): string[] => {
  let n = 0
  const insert = buildConcernInsert(concept(), {
    answers: {}, ...(scope ? { scope } : {}), elements: [], metamodel: builtInGovernanceMetamodel(), today: '2026-11-29',
    newId: () => `id-${++n}`, place: () => ({ x: 0, y: 0 }),
  })
  return Object.values(insert.nodes).map((x) => x.label).sort()
}

describe('a pack\'s questions in two levels', () => {
  it('a question of the second level is asked only when its group\'s scope answers open it, and the elements it picks stay out otherwise (Pack questions in two levels)', () => {
    expect(askedParams([TIER, ZONES], [DOWNTIME], { DOWNTIME: 'hours' }).map((p) => p.key)).toEqual(['TIER'])
    // Unanswered: the scope question's default, the smaller system.
    expect(askedParams([TIER, ZONES], [DOWNTIME], {}).map((p) => p.key)).toEqual(['TIER'])
    expect(askedParams([TIER, ZONES], [DOWNTIME], { DOWNTIME: 'critical' }).map((p) => p.key)).toEqual(['TIER', 'ZONES'])
    // Without scope answers (the Hub's own wizard): every question.
    expect(askedParams([TIER, ZONES], [DOWNTIME], undefined).map((p) => p.key)).toEqual(['TIER', 'ZONES'])

    expect(labels({ DOWNTIME: 'hours' })).toEqual(['Target 99.9%', 'Target measured'])
    expect(labels({ DOWNTIME: 'critical' })).toEqual(['Redundant across two zones', 'Target 99.9%', 'Target measured', 'Zone loss survived'])
    expect(labels()).toHaveLength(4)
  })

  it('a question\'s scope condition on a key its group does not ask, or an answer it does not offer, is a problem of the pack', () => {
    const c = concept()
    c.templateParams = [TIER, { ...ZONES, scopeWhen: { LOAD: ['large'] } }, { ...ZONES, key: 'BUDGET', scopeWhen: { DOWNTIME: ['never'] } }]
    const doc = { hub: { ...c, nodes: undefined, relations: undefined }, nodes: c.nodes, relations: c.relations } as unknown as HubRadicalDoc
    const problems = concernPackProblems(doc)
    expect(problems).toContain('question ZONES: scopeWhen names LOAD, which is no scope question of the group')
    expect(problems).toContain('question BUDGET: scopeWhen DOWNTIME = "never" is none of its answers')
  })
})

import { describe, expect, it } from 'vitest'
import { checkModel, type Measurement } from '../src/check'
import { checkAddNode, checkAddRelation, insertNode, type ModelState } from '../src/model'
import { builtInGovernanceMetamodel, validateModel } from '../src/metamodel'
import type { C4Node, C4Relation, DiagramData } from '../src/c4'

// The record types of the Radical (governance) preset, as a model under it
// behaves: what a new record starts with, which values and places it takes,
// and which relations follow a requirement to what realises, tests and
// decides it.

const node = (id: string, type: string, props: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label: id, x: 0, y: 0, width: 200, height: 100, collapsed: false, ...props }) as C4Node
const fields = (n: C4Node | undefined): Record<string, unknown> => n as unknown as Record<string, unknown>

function state(...nodes: C4Node[]): ModelState {
  return { c4Nodes: Object.fromEntries(nodes.map((n) => [n.id, n])), c4Relations: {}, views: {}, activeViewId: null, metamodel: builtInGovernanceMetamodel() }
}

/** A record of `type` added with nothing but its name, as the model keeps it. */
function added(type: string): Record<string, unknown> {
  const s = state()
  expect(checkAddNode(s, node('new', type))).toBeNull()
  insertNode(s, 'new', node('new', type))
  return fields(s.c4Nodes.new)
}

/** The Validation messages about `key` of one record of `type` holding `props`. */
function badOption(type: string, key: string, props: Record<string, unknown>): string[] {
  const s = state(node('x', type, props))
  return validateModel(s.c4Nodes, s.c4Relations, s.metamodel!).filter((i) => i.id === `bad-option:x:${key}`).map((i) => i.message)
}

const propertiesOf = (type: string) => builtInGovernanceMetamodel().nodeTypes[type].properties ?? []
const property = (type: string, key: string) => propertiesOf(type).find((p) => p.key === key)

/** Why a relation of `relationType` from an element of type `from` to one of type `to` is refused, or null. */
function refusal(relationType: string, from: string, to: string): string | null {
  const s = state(node('a', from), node('b', to))
  return checkAddRelation(s, { sourceId: 'a', targetId: 'b', relationType } as Omit<C4Relation, 'id'>)
}

describe('the ADR type of the governance preset', () => {
  it('starts an ADR as proposed, takes the four statuses only, and keeps date, context, decision, consequences and alternatives considered', () => {
    expect(added('adr').status).toBe('proposed')
    for (const status of ['proposed', 'accepted', 'deprecated', 'superseded']) expect(badOption('adr', 'status', { status }), status).toEqual([])
    expect(badOption('adr', 'status', { status: 'rejected' })).toEqual([
      'ADR "x": "Status" is "rejected", which is not one of its options (proposed, accepted, deprecated, superseded).',
    ])
    expect(property('adr', 'date')).toMatchObject({ label: 'Date', type: 'text' })
    for (const [key, label] of [['context', 'Context'], ['decision', 'Decision'], ['consequences', 'Consequences'], ['alternatives', 'Alternatives considered']]) {
      expect(property('adr', key), key).toMatchObject({ label, type: 'textarea' })
    }
  })
})

describe('the Blueprint type of the governance preset', () => {
  it('has a status, a domain or context and a rationale, goes at the root or into a domain or group, and is made by a Hub import only', () => {
    const blueprint = builtInGovernanceMetamodel().nodeTypes.blueprint
    expect(added('blueprint').status).toBe('draft')
    for (const status of ['draft', 'reviewed', 'approved', 'deprecated']) expect(badOption('blueprint', 'status', { status }), status).toEqual([])
    expect(badOption('blueprint', 'status', { status: 'final' })).toHaveLength(1)
    expect(property('blueprint', 'domain')).toMatchObject({ label: 'Domain / Context', type: 'text' })
    expect(property('blueprint', 'rationale')).toMatchObject({ label: 'Rationale', type: 'textarea' })
    // Where it may go: the root, a domain, a group; not a system.
    const into = (parentType: string): string | null => {
      const s = state(node('p', parentType))
      return checkAddNode(s, node('b', 'blueprint', { parentId: 'p' }))
    }
    expect(checkAddNode(state(), node('b', 'blueprint'))).toBeNull()
    expect(into('domain')).toBeNull()
    expect(into('group')).toBeNull()
    expect(into('system')).toMatch(/^Cannot place Blueprint inside /)
    // The palette leaves a Hub-only type out (packages/ui ElementPalette).
    expect(blueprint.hubOnly).toBe(true)
    const others = Object.values(builtInGovernanceMetamodel().nodeTypes).filter((t) => t.hubOnly).map((t) => t.id)
    expect(others).toEqual(['blueprint'])
  })
})

describe('the Fitness Function type of the governance preset', () => {
  const NOW = Date.parse('2026-10-29T12:00:00Z')
  const DAY = 86400e3
  const measured = (metric: string, value: number, daysAgo: number): Measurement =>
    ({ metric, value, unit: 'ms', labels: {}, source: 'json', at: new Date(NOW - daysAgo * DAY).toISOString() })
  const model = (props: Record<string, unknown>): DiagramData => ({
    metamodel: builtInGovernanceMetamodel(),
    nodes: [node('ff', 'fitness-fn', props)],
    relations: [],
  })
  const status = (props: Record<string, unknown>, measurements: Measurement[]): string | undefined =>
    checkModel(model(props), {}, { measurements, now: NOW }).evidence?.nodes.ff.status

  it('describes what it measures and is checked by its metrics, one condition per line, combined as it says, on measurements no older than its max age', () => {
    expect(property('fitness-fn', 'description')).toMatchObject({ type: 'textarea' })
    for (const key of ['metrics', 'combine', 'max_age']) expect(property('fitness-fn', key), key).toBeDefined()
    expect(property('fitness-fn', 'metrics')!.type).toBe('textarea')
    const metrics = 'checkout.p95 <= 300 ms\nsearch.p95 <= 200 ms'
    const fresh = [measured('checkout.p95', 250, 1), measured('search.p95', 400, 1)]
    // Two lines are two conditions: one holds, one does not.
    const evidence = checkModel(model({ metrics }), {}, { measurements: fresh, now: NOW }).evidence!.nodes.ff
    expect(evidence.conditions!.map((c) => c.outcome)).toEqual(['passed', 'failed'])
    // How they combine: all of them unless it says otherwise.
    expect(status({ metrics }, fresh)).toBe('failed')
    expect(status({ metrics, combine: 'any' }, fresh)).toBe('passed')
    // How old a measurement may be.
    const old = [measured('checkout.p95', 250, 10), measured('search.p95', 150, 10)]
    expect(status({ metrics }, old)).toBe('passed')
    expect(status({ metrics, max_age: '7d' }, old)).toBe('stale')
  })
})

describe('the Scenario type of the governance preset', () => {
  it('has Given, When and Then fields and one for extra And/But steps in raw Gherkin, and names no tests itself', () => {
    expect(propertiesOf('scenario').slice(0, 4).map((p) => [p.key, p.label, p.type])).toEqual([
      ['given', 'Given', 'textarea'],
      ['when', 'When', 'textarea'],
      ['then', 'Then', 'textarea'],
      ['gherkin', 'Extra steps (And/But, raw Gherkin)', 'textarea'],
    ])
    // A scenario written with them is a valid record that nothing is missing from.
    const s = state(node('s', 'scenario', { given: 'a cart', when: 'the customer pays', then: 'the order is placed', gherkin: 'And a receipt is sent' }))
    expect(validateModel(s.c4Nodes, s.c4Relations, s.metamodel!).filter((i) => i.nodeId === 's')).toEqual([])
    // The tests that run it are bound in the repository's .radical/radical.json, not in a field of the scenario.
    expect(propertiesOf('scenario').map((p) => p.key)).toEqual(['given', 'when', 'then', 'gherkin', 'metrics', 'combine', 'max_age'])
  })
})

describe('the trace links of a requirement in the governance preset', () => {
  it('lets a C4 or domain element, a state machine or an entity satisfy it, a scenario verify it or a state machine, and it trace to an ADR or a fitness function', () => {
    for (const from of ['person', 'system', 'container', 'component', 'database', 'webapp', 'queue', 'domain', 'state-machine', 'entity']) {
      expect(refusal('satisfies', from, 'requirement'), `${from} satisfies`).toBeNull()
    }
    expect(refusal('satisfies', 'adr', 'requirement')).toMatch(/^Relation not allowed: /)
    expect(refusal('satisfies', 'requirement', 'system')).toMatch(/^Relation not allowed: /)

    expect(refusal('verifies', 'scenario', 'requirement')).toBeNull()
    expect(refusal('verifies', 'scenario', 'state-machine')).toBeNull()
    expect(refusal('verifies', 'scenario', 'adr')).toMatch(/^Relation not allowed: /)
    expect(refusal('verifies', 'requirement', 'scenario')).toMatch(/^Relation not allowed: /)

    expect(refusal('traces-to', 'requirement', 'adr')).toBeNull()
    expect(refusal('traces-to', 'requirement', 'fitness-fn')).toBeNull()
    expect(refusal('traces-to', 'requirement', 'system')).toMatch(/^Relation not allowed: /)
    expect(refusal('traces-to', 'adr', 'requirement')).toMatch(/^Relation not allowed: /)
  })
})

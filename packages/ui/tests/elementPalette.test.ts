/**
 * The Elements palette groups the metamodel's types by category, in the
 * categories' order, puts the types no category lists under Custom, and
 * leaves out the types made only by a Hub import.
 */
import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { builtInC4Metamodel, builtInGovernanceMetamodel, NODE_TYPE_CATEGORIES, nodeTypeCategory, type Metamodel } from '@radical/common/metamodel'

// The palette reads the store through selectors: here a model with no view
// open and the metamodel under test.
const shown = vi.hoisted(() => ({ metamodel: null as unknown }))
vi.mock('../src/store/diagramStore', () => ({
  useDiagramStore: (select: (s: unknown) => unknown) => select({ metamodel: shown.metamodel, activeViewId: null, views: {}, c4Nodes: {}, c4Relations: {} }),
}))

import { ElementPalette } from '../src/components/ElementPalette'

/** The palette as drawn for `metamodel`: its groups in order, each with the names of its types. */
function palette(metamodel: Metamodel): Array<[group: string, types: string[]]> {
  shown.metamodel = metamodel
  const html = renderToStaticMarkup(createElement(ElementPalette))
  return html.split('<div class="palette-group"').slice(1).map((part) => [
    /class="palette-group-label">([^<]*)</.exec(part)![1],
    [...part.matchAll(/class="palette-label">([^<]*)</g)].map((m) => m[1]),
  ])
}

/** The Radical metamodel with a type of the user's own, in no category. */
function withCustomType(): Metamodel {
  const mm = builtInGovernanceMetamodel()
  return { ...mm, nodeTypes: { gadget: { ...builtInC4Metamodel().nodeTypes.system, id: 'gadget', label: 'Gadget', builtin: false }, ...mm.nodeTypes } }
}

describe('the Elements palette', () => {
  it('groups the types by category, in the order of the categories', () => {
    const groups = palette(builtInGovernanceMetamodel())
    expect(groups.map(([label]) => label)).toEqual(['C4', 'Domain', 'Governance', 'Requirements', 'States', 'Process', 'UX', 'Other'])
    expect(groups.map(([label]) => label)).toEqual(NODE_TYPE_CATEGORIES.map((c) => c.label))
    const of = Object.fromEntries(groups)
    expect(of.C4).toEqual(['Person', 'Software System', 'Container', 'Component', 'Database', 'Web App', 'Queue'])
    expect(of.Domain).toEqual(['Domain', 'Entity'])
    expect(of.Requirements).toEqual(['Need', 'Requirement', 'Scenario'])
    expect(of.States).toEqual(['State Machine', 'State', 'Pseudostate', 'Event'])
    expect(of.UX).toEqual(['Mockup'])
    expect(of.Other).toEqual(['Group'])
  })

  it('leaves a category out when the metamodel has none of its types', () => {
    expect(palette(builtInC4Metamodel()).map(([label]) => label)).toEqual(['C4', 'Other'])
  })

  it('puts a type no category lists under Custom, after the categories', () => {
    expect(nodeTypeCategory('gadget')).toEqual({ id: 'custom', label: 'Custom' })
    const groups = palette(withCustomType())
    expect(groups[groups.length - 1]).toEqual(['Custom', ['Gadget']])
    expect(groups.slice(0, -1).map(([label]) => label)).toEqual(['C4', 'Domain', 'Governance', 'Requirements', 'States', 'Process', 'UX', 'Other'])
    expect(groups.slice(0, -1).flatMap(([, types]) => types)).not.toContain('Gadget')
  })

  it('leaves out the types made only by a Hub import: a Blueprint, and a custom type marked so', () => {
    const mm = builtInGovernanceMetamodel()
    expect(mm.nodeTypes.blueprint.hubOnly).toBe(true)
    expect(nodeTypeCategory('blueprint').label).toBe('Governance')
    const groups = Object.fromEntries(palette(mm))
    expect(groups.Governance).toEqual(['ADR', 'Fitness Function'])
    expect(Object.values(groups).flat()).not.toContain('Blueprint')
    // Not Hub-only any more, it is offered with the rest of its category.
    const open: Metamodel = { ...mm, nodeTypes: { ...mm.nodeTypes, blueprint: { ...mm.nodeTypes.blueprint, hubOnly: false } } }
    expect(Object.fromEntries(palette(open)).Governance).toEqual(['ADR', 'Fitness Function', 'Blueprint'])
    // A custom type made only by import has no chip either, and no Custom group for it alone.
    const custom = withCustomType()
    custom.nodeTypes.gadget.hubOnly = true
    expect(palette(custom).map(([label]) => label)).not.toContain('Custom')
  })
})

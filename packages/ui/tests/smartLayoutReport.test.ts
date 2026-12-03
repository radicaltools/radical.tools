/**
 * What "Why this layout?" shows after Smart Layout (Ensemble) applied a
 * layout: every candidate with its composite score, rendered crossings and
 * overdraws, which one won, the crossings before and after, the planarity
 * verdict and what annealing did to the cost. The store keeps it as the
 * last report; SmartLayoutButton draws it.
 */
import { it, expect, afterEach } from 'vitest'
import type { C4Node, C4Relation, DiagramData } from '@radical/common/c4'
import { useDiagramStore } from '../src/store/diagramStore'

const s = useDiagramStore.getState
afterEach(() => s().stopLiveLayout())

/** Six systems far apart, related so that the lines cross as they stand, on a view set to the Ensemble. */
function tangled(): DiagramData {
  const nodes = Array.from({ length: 6 }, (_, i) => ({ id: `n${i}`, type: 'system', label: `N${i}`, x: (i % 3) * 2400, y: Math.floor(i / 3) * 2400, width: 300, height: 180, collapsed: false })) as C4Node[]
  const pairs: Array<[number, number]> = [[0, 4], [1, 3], [1, 5], [2, 4], [0, 5], [2, 3]]
  const relations = pairs.map(([a, b], i) => ({ id: `r${i}`, sourceId: `n${a}`, targetId: `n${b}` })) as C4Relation[]
  return { nodes, relations, views: [{ id: 'v', name: 'V', nodeIds: [], positions: {}, layoutMode: 'ensemble' }] } as DiagramData
}

it('keeps a report of the layout it applied: every candidate scored, the winner among them, crossings before and after, planarity and the annealing cost', async () => {
  s().setAppMode('designer')
  s().loadDiagram(tangled())
  s().setActiveView('v')
  useDiagramStore.setState({ lastSmartLayoutReport: null })
  const before = Object.values(s().c4Nodes).map((n) => `${n.id}:${n.x},${n.y}`)

  await s().runSmartLayout()

  // A new layout was applied…
  expect(Object.values(s().c4Nodes).map((n) => `${n.id}:${n.x},${n.y}`)).not.toEqual(before)
  // …and the report explains it.
  const report = s().lastSmartLayoutReport!
  expect(report).not.toBeNull()
  expect(report.tidy).toBeUndefined()
  // Every candidate: its name, composite score, rendered crossings and overdraws.
  expect(report.candidates.length).toBeGreaterThan(1)
  expect(new Set(report.candidates.map((c) => c.name)).size).toBe(report.candidates.length)
  for (const c of report.candidates) {
    expect(c.name).not.toBe('')
    expect(Number.isFinite(c.composite), c.name).toBe(true)
    expect(Number.isInteger(c.renderedCrossings) && c.renderedCrossings >= 0, c.name).toBe(true)
    expect(Number.isInteger(c.renderedOverdraws) && c.renderedOverdraws >= 0, c.name).toBe(true)
  }
  // The winner is one of them, so its row can be marked.
  expect(report.candidates.filter((c) => c.name === report.winnerName)).toHaveLength(1)
  // Crossings before and after: the six lines crossed as they stood.
  expect(report.before.crossings).toBeGreaterThan(0)
  expect(report.after.crossings).toBeLessThan(report.before.crossings)
  expect(report.after.overdraws).toBeGreaterThanOrEqual(0)
  // The planarity verdict, with how many relations cross of how many.
  expect(['planar', 'near-planar', 'tangled']).toContain(report.planarity.verdict)
  expect(report.planarity.totalEdges).toBe(6)
  expect(report.planarity.crossingEdges).toBeLessThanOrEqual(6)
  // What annealing did to the cost: from, to, over how many iterations.
  expect(Number.isFinite(report.refinement.before)).toBe(true)
  expect(Number.isFinite(report.refinement.after)).toBe(true)
  expect(report.refinement.iterations).toBeGreaterThan(0)
}, 60_000)

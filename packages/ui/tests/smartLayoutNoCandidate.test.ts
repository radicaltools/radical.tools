/**
 * Smart Layout (Ensemble) whose engines all fail or return no positions
 * has no candidate: the canvas stays as it is, nothing is saved or put on
 * the undo history, and the user is warned that no candidate produced a
 * result.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { C4Node, C4Relation, DiagramData } from '@radical/common/c4'

// Every engine of the ensemble runs ELK: 'throw' fails each, 'empty' has
// each return no positions, 'real' runs them.
const engines = vi.hoisted(() => ({ mode: 'real' as 'throw' | 'empty' | 'real', runs: 0 }))
vi.mock('@radical/layout/elkLayout', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@radical/layout/elkLayout')>()
  return {
    ...actual,
    applyElkLayout: async (...args: Parameters<typeof actual.applyElkLayout>) => {
      engines.runs++
      if (engines.mode === 'throw') throw new Error('engine failed')
      if (engines.mode === 'empty') return {}
      return actual.applyElkLayout(...args)
    },
  }
})

import { useDiagramStore } from '../src/store/diagramStore'

const s = useDiagramStore.getState

/** A chain of systems scattered far apart, on a view set to the Ensemble. */
function scattered(): DiagramData {
  const nodes = Array.from({ length: 6 }, (_, i) => ({ id: `n${i}`, type: 'system', label: `N${i}`, x: (i % 3) * 2400, y: Math.floor(i / 3) * 2400, width: 300, height: 180, collapsed: false })) as C4Node[]
  const relations = nodes.slice(1).map((n, i) => ({ id: `r${i}`, sourceId: `n${i}`, targetId: n.id })) as C4Relation[]
  return { nodes, relations, views: [{ id: 'v', name: 'V', nodeIds: [], positions: {}, layoutMode: 'ensemble' }] } as DiagramData
}
const places = (): Record<string, string> =>
  Object.fromEntries(Object.values(s().c4Nodes).map((n) => [n.id, `${n.x},${n.y} ${n.width}x${n.height}`]))
const notices = (): Array<[string, string]> => s().notifications.map((n) => [n.severity, n.message])

describe('Smart Layout with no candidate, in the store', () => {
  let warn: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    engines.runs = 0
    s().setAppMode('designer')
    s().loadDiagram(scattered())
    s().setActiveView('v')
    useDiagramStore.setState({ notifications: [], lastSmartLayoutReport: null })
  })
  afterEach(() => { warn.mockRestore(); s().stopLiveLayout() })

  it.each(['throw', 'empty'] as const)('leaves every position unchanged and warns the user (every engine: %s)', async (mode) => {
    engines.mode = mode
    const before = places()
    const undoBefore = s().canUndo
    await s().runSmartLayout()
    expect(engines.runs).toBeGreaterThan(1)
    expect(places()).toEqual(before)
    expect(notices()).toEqual([['warning', 'Smart layout: no candidate produced a result.']])
    // Nothing was applied: no report to explain, no step to undo, and the run is over.
    expect(s().lastSmartLayoutReport).toBeNull()
    expect(s().canUndo).toBe(undoBefore)
    expect(s().isLayoutRunning).toBe(false)
  }, 60_000)

  it('moves the elements and warns of nothing when the engines work', async () => {
    engines.mode = 'real'
    const before = places()
    await s().runSmartLayout()
    expect(engines.runs).toBeGreaterThan(1)
    expect(places()).not.toEqual(before)
    expect(notices().filter(([severity]) => severity === 'warning')).toEqual([])
  }, 60_000)
})

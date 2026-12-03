/**
 * When every engine of Smart Layout fails, or returns no positions, there
 * is no candidate: the result names none, moves nothing and says it kept
 * the current layout. One failing engine only drops its own candidate.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { C4Node, C4Relation, PositionMap } from '@radical/common/c4'

// What each engine run does, in turn: 'throw', 'empty' or 'real'.
const engines = vi.hoisted(() => ({ plan: (_run: number): 'throw' | 'empty' | 'real' => 'real', runs: 0 }))
vi.mock('../src/elkLayout', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/elkLayout')>()
  return {
    ...actual,
    applyElkLayout: async (...args: Parameters<typeof actual.applyElkLayout>): Promise<PositionMap> => {
      const what = engines.plan(engines.runs++)
      if (what === 'throw') throw new Error('engine failed')
      if (what === 'empty') return {}
      return actual.applyElkLayout(...args)
    },
  }
})

import { runSmartLayoutCore, runSmartLayoutWorkerPhase } from '../src/smartLayout'

function node(id: string, x: number, y: number): C4Node {
  return { id, type: 'system', label: id, x, y, width: 200, height: 100, collapsed: false }
}
/** A chain of four systems scattered far apart: any engine would pull them in. */
function scattered(): { nodes: Record<string, C4Node>; relations: Record<string, C4Relation> } {
  const nodes = { a: node('a', 0, 0), b: node('b', 3000, 100), c: node('c', 200, 2500), d: node('d', 2800, 2700) }
  const relations = {
    ab: { id: 'ab', sourceId: 'a', targetId: 'b' },
    bc: { id: 'bc', sourceId: 'b', targetId: 'c' },
    cd: { id: 'cd', sourceId: 'c', targetId: 'd' },
  }
  return { nodes, relations }
}

describe('Smart Layout with no candidate', () => {
  let warn: ReturnType<typeof vi.spyOn>
  beforeEach(() => { engines.runs = 0; warn = vi.spyOn(console, 'warn').mockImplementation(() => {}) })
  afterEach(() => { warn.mockRestore() })

  it.each([
    ['fails', () => 'throw' as const],
    ['returns no positions', () => 'empty' as const],
    ['fails or returns no positions, in turn', (run: number) => (run % 2 ? 'empty' as const : 'throw' as const)],
  ])('leaves every position as it is when every engine %s', async (_, plan) => {
    engines.plan = plan
    const { nodes, relations } = scattered()
    const before = structuredClone(nodes)
    const progress: Array<{ phase: string; done?: number; total?: number }> = []
    const result = await runSmartLayoutCore(nodes, relations, undefined, (p) => progress.push(p))
    // Every engine was tried.
    const tried = progress.filter((p) => p.phase === 'candidates').at(-1)!
    expect(tried.total).toBeGreaterThan(1)
    expect(tried.done).toBe(tried.total)
    expect(engines.runs).toBe(tried.total)
    // No candidate, nothing to apply, and the result says so.
    expect(result.candidates).toEqual([])
    expect(result.winner.positions).toEqual({})
    expect(result.keptCurrent).toBe(true)
    expect(result.refinement.iterations).toBe(0)
    expect(result.refinement.after).toBe(result.refinement.before)
    expect(nodes).toEqual(before)
  })

  it('still lays out with the engines that are left when some fail', async () => {
    // Only the third engine works.
    engines.plan = (run) => (run === 2 ? 'real' : run % 2 ? 'empty' : 'throw')
    const { nodes, relations } = scattered()
    const result = await runSmartLayoutCore(nodes, relations)
    expect(result.candidates.length).toBeGreaterThan(0)
    expect(Object.keys(result.winner.positions).sort()).toEqual(['a', 'b', 'c', 'd'])
  })

  it('names no candidate either when the ranking is handed no engine results', async () => {
    const { nodes, relations } = scattered()
    const result = await runSmartLayoutWorkerPhase(nodes, relations, [])
    expect(result.candidates).toEqual([])
    expect(result.winner.positions).toEqual({})
    expect(result.keptCurrent).toBe(true)
  })
})

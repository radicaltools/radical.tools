/**
 * Views that Smart Layout used to leave as they were, or take minutes over:
 * an invisible group lying across a frame, an empty band no single element
 * can close, and a view whose elements were never arranged.
 */
import { describe, expect, it } from 'vitest'
import { TIDY_BUDGET, runTidyLayout } from '../../src/tidy'
import { Layout } from '../../src/tidy/layout'
import { projectPositions } from '../../src/smartLayout'
import type { C4Node, C4Relation } from '@radical/common/c4'

const node = (id: string, type: string, parentId: string | undefined, x: number, y: number, width = 200, height = 120): C4Node =>
  ({ id, type, label: id, parentId, x, y, width, height, collapsed: false } as unknown as C4Node)
const line = (sourceId: string, targetId: string): C4Relation =>
  ({ id: `${sourceId}-${targetId}`, sourceId, targetId, relationType: 'interacts' } as unknown as C4Relation)
const byId = <T extends { id: string }>(items: T[]): Record<string, T> => Object.fromEntries(items.map((item) => [item.id, item]))

/** The boxes a reader sees after Smart Layout. */
function laidOut(nodes: Record<string, C4Node>, relations: Record<string, C4Relation>, frames: string[] = []) {
  const result = runTidyLayout(nodes, relations, { frames, budget: TIDY_BUDGET })
  return { result, layout: new Layout(projectPositions(nodes, result.winner.positions), undefined, [], frames) }
}

function seenOnEachOther(layout: Layout): string[] {
  const ids = layout.ids().filter((id) => !layout.isTight(id))
  const out: string[] = []
  for (const a of ids) for (const b of ids) {
    if (a >= b || layout.holds(a, b) || layout.holds(b, a)) continue
    const p = layout.box(a)!, q = layout.box(b)!
    if (p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h) out.push(`${a} on ${b}`)
  }
  return out
}

describe('an invisible group across a frame', () => {
  /** A group the view draws no frame for holds one element above the frame and one below it. */
  const nodes = byId([
    node('sys', 'system', undefined, 0, 0, 1400, 1400),
    node('cli', 'container', 'sys', 100, 400, 900, 300),
    node('check', 'component', 'cli', 40, 100),
    node('sense', 'component', 'cli', 640, 100),
    node('shared', 'group', 'sys', 100, 100, 900, 1000),
    node('common', 'component', 'shared', 640, 0),
    node('files', 'component', 'shared', 0, 880),
  ])
  const relations = byId([line('check', 'common'), line('sense', 'files'), line('check', 'files')])

  it('keeps no move from being taken', () => {
    const { result, layout } = laidOut(nodes, relations, ['sys', 'shared'])
    expect(result.keptCurrent).toBe(false)
    expect(result.tidy.after.total).toBeLessThan(result.tidy.before.total)
    expect(seenOnEachOther(layout)).toEqual([])
  })

  it('is no obstacle of its own: only what a reader sees is', () => {
    const layout = new Layout(nodes, undefined, [], ['sys', 'shared'])
    expect(layout.allClear(['check', 'common', 'files'])).toBe(true)
    // Drawn with a frame, the same group lies on the other.
    expect(new Layout(nodes, undefined, [], ['sys']).allClear(['check'])).toBe(false)
  })
})

describe('an empty band', () => {
  it('is closed up by moving everything past it at once', () => {
    // Two squares of four, each held together by its lines, far apart.
    const square = (p: string, x: number): C4Node[] => [node(`${p}1`, 'system', undefined, x, 0), node(`${p}2`, 'system', undefined, x + 320, 0), node(`${p}3`, 'system', undefined, x, 260), node(`${p}4`, 'system', undefined, x + 320, 260)]
    const nodes = byId([...square('a', 0), ...square('b', 3000)])
    const ring = (p: string): C4Relation[] => [line(`${p}1`, `${p}2`), line(`${p}2`, `${p}4`), line(`${p}1`, `${p}3`), line(`${p}3`, `${p}4`)]
    const relations = byId([...ring('a'), ...ring('b'), line('a2', 'b1'), line('a4', 'b3')])
    expect(nodes.b1.x - (nodes.a2.x + nodes.a2.width)).toBe(2480)
    const { layout, result } = laidOut(nodes, relations)
    const left = Math.max(...['a1', 'a2', 'a3', 'a4'].map((id) => layout.box(id)!.x + layout.box(id)!.w))
    const right = Math.min(...['b1', 'b2', 'b3', 'b4'].map((id) => layout.box(id)!.x))
    expect(right - left).toBeLessThan(400)
    expect(result.tidy.after.crossings).toBe(0)
  })
})

describe('a view never arranged', () => {
  it('is drawn together from wherever its elements stood, within the budget', () => {
    const nodes = byId(Array.from({ length: 24 }, (_, i) => node(`n${i}`, 'system', undefined, (i * 7919) % 90_000, (i * 3571) % 20_000)))
    const relations = byId(Array.from({ length: 24 }, (_, i) => line(`n${i}`, `n${(i * 5 + 1) % 24}`)).filter((r) => r.sourceId !== r.targetId))
    const { result, layout } = laidOut(nodes, relations)
    const boxes = layout.ids().map((id) => layout.box(id)!)
    expect(Math.max(...boxes.map((b) => b.x + b.w)) - Math.min(...boxes.map((b) => b.x))).toBeLessThan(5000)
    expect(Math.max(...boxes.map((b) => b.y + b.h)) - Math.min(...boxes.map((b) => b.y))).toBeLessThan(5000)
    expect(result.tidy.steps.map((step) => step.kind)).toContain('rough')
    expect(result.tidy.budgetOut).toBe(false)
    expect(seenOnEachOther(layout)).toEqual([])
  })
})

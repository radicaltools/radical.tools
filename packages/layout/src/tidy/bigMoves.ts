/**
 * The moves a person makes when no small one helps any more: an empty band
 * across the diagram (or a frame) closed up, and an element whose lines are
 * tangled taken out and put beside what it relates to. They move many
 * elements, or one a long way, so each is judged on the whole diagram
 * (index.ts) and only after the small moves have nothing left to gain.
 */
import type { C4Node } from '@radical/common/c4'
import { type CostIndex, type Line, isStraight } from './cost'
import type { Layout } from './layout'
import { type Move, placeNear } from './moves'

/** Elements put elsewhere are tried on views of up to this many. */
export const RESEAT_UP_TO = 80
/** Bands are closed on views of up to this many elements: each is judged on
 *  the whole diagram, which on 300 elements doubled the time of a run. */
export const SQUEEZE_UP_TO = 150

const leavesOf = (l: Layout, scope: string | undefined): string[] =>
  (scope ? l.descendants(scope) : l.ids()).filter((id) => !l.isFrame(id))

/** Everything past an empty band drawn up to what is before it. The band is
 *  empty when no element lies in it; frames may span it, and shrink. */
export function squeezeMoves(l: Layout, nodes: Record<string, C4Node>): Move[] {
  if (l.ids().length > SQUEEZE_UP_TO) return []
  const moves: Move[] = []
  const scopes: (string | undefined)[] = [undefined, ...l.ids().filter((id) => l.isFrame(id) && !l.isTight(id))]
  for (const scope of scopes) {
    const ids = leavesOf(l, scope)
    if (ids.length < 2) continue
    for (const axis of ['x', 'y'] as const) {
      const from = (id: string): number => (axis === 'x' ? l.box(id)!.x : l.box(id)!.y)
      const to = (id: string): number => from(id) + (axis === 'x' ? l.box(id)!.w : l.box(id)!.h)
      const sorted = [...ids].sort((a, b) => from(a) - from(b))
      let end = to(sorted[0])
      for (let i = 1; i < sorted.length; i++) {
        const band = from(sorted[i]) - end
        const at = end
        end = Math.max(end, to(sorted[i]))
        if (band < 2 * l.gapOf(scope)) continue
        const before = sorted.filter((id) => to(id) <= at)
        const after = sorted.filter((id) => from(id) > at)
        for (const [part, sign] of [[after, -1], [before, 1]] as const) {
          // The whole diagram is handed over from the top left: one side is enough there.
          if ((!scope && sign > 0) || part.some((id) => l.fixed(id))) continue
          for (const share of [1, 0.75, 0.5, 0.25]) {
            const d = sign * (band - l.gapOf(scope)) * share
            moves.push({
              kind: 'squeeze', ids: part, variant: `${scope ?? ''}:${axis}:${i}:${sign}:${share}`,
              description: `The empty ${axis === 'x' ? 'column' : 'row'}${scope ? ` in ${nodes[scope].label || scope}` : ''} closed up`,
              apply: (lay) => {
                for (const id of part) lay.moveBy(id, axis === 'x' ? d : 0, axis === 'y' ? d : 0)
                return lay.allClear(lay.ids().filter((id) => !lay.isFrame(id)))
              },
            })
          }
        }
      }
    }
  }
  return moves
}

/** An element with a slanted line, tried on each side of each thing it
 *  relates to and in the middle of them all, at the nearest free place. */
export function reseatMoves(l: Layout, nodes: Record<string, C4Node>, lines: Line[], index: CostIndex): Move[] {
  if (l.ids().length > RESEAT_UP_TO) return []
  const moves: Move[] = []
  for (const id of l.ids()) {
    if (l.fixed(id) || l.isTight(id)) continue
    const own = (index.linesOf.get(id) ?? []).filter((x) => x.a !== x.b)
    if (!own.length || own.every((x) => isStraight(index, x))) continue
    const others = [...new Set(own.map((x) => (x.a === id ? x.b : x.a)))].filter((o) => !l.holds(o, id) && !l.holds(id, o))
    if (!others.length) continue
    const b = l.box(id)!
    const gap = l.lineGapOf(l.parentOf(id))
    const spots: [string, number, number][] = []
    const mean = (f: (o: string) => number): number => others.reduce((s, o) => s + f(o), 0) / others.length
    if (others.length > 1) spots.push(['middle', mean((o) => l.box(o)!.cx), mean((o) => l.box(o)!.cy)])
    for (const o of others) {
      const r = l.box(o)!
      spots.push(
        [`${o}:right`, r.x + r.w + gap + b.w / 2, r.cy], [`${o}:left`, r.x - gap - b.w / 2, r.cy],
        [`${o}:below`, r.cx, r.y + r.h + gap + b.h / 2], [`${o}:above`, r.cx, r.y - gap - b.h / 2],
      )
    }
    for (const [variant, cx, cy] of spots) {
      moves.push({
        kind: 'reseat', ids: [id], variant,
        description: `${nodes[id].label || id} put beside what it relates to`,
        apply: (lay) => placeNear(lay, id, cx, cy),
      })
    }
  }
  return moves
}

/** Two elements of one level, however far apart, that change places (near
 *  ones are tried with the small moves). */
export function farSwapMoves(l: Layout, nodes: Record<string, C4Node>, index: CostIndex): Move[] {
  if (l.ids().length > RESEAT_UP_TO) return []
  const moves: Move[] = []
  const tangled = (id: string): boolean => (index.linesOf.get(id) ?? []).some((x) => !isStraight(index, x))
  const levels = new Map<string, string[]>()
  for (const id of l.ids()) if (!l.isTight(id) && !l.isFrame(id)) levels.set(l.parentOf(id) ?? '', [...(levels.get(l.parentOf(id) ?? '') ?? []), id])
  for (const ids of levels.values()) {
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i], b = ids[j]
      if (l.fixed(a) || l.fixed(b) || !(tangled(a) || tangled(b))) continue
      moves.push({
        kind: 'swap', ids: [a, b], variant: 'far',
        description: `${nodes[a].label || a} and ${nodes[b].label || b} change places`,
        apply: (lay) => {
          const p = lay.box(a)!, q = lay.box(b)!
          lay.moveTo(a, q.cx - p.w / 2, q.cy - p.h / 2)
          lay.moveTo(b, p.cx - q.w / 2, p.cy - q.h / 2)
          return lay.allClear([a, b])
        },
      })
    }
  }
  return moves
}

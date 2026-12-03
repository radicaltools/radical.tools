/**
 * Smart Layout favours a bounding box of √2 : 1, either way up: the score
 * of a layout carries a penalty that is nothing at that ratio (or squarer)
 * and grows with the cube of how far the box is from it.
 */
import { describe, it, expect } from 'vitest'
import { computeCompositeScore } from '../src/smartLayout'
import { W_ASPECT } from '../src/scoreWeights'
import type { C4Node } from '@radical/common/c4'

function node(id: string, x: number, y: number, w = 200, h = 100): C4Node {
  return { id, type: 'system', label: id, x, y, width: w, height: h, collapsed: false }
}

/** Two elements at opposite corners of a box `width` × `height`. */
function corners(width: number, height: number): Record<string, C4Node> {
  return { a: node('a', 0, 0), b: node('b', width - 200, height - 100) }
}
const penalty = (width: number, height: number): number => computeCompositeScore(corners(width, height), {}).aspectPenalty

describe('the aspect-ratio penalty of Smart Layout', () => {
  const H = 1000

  it('is nothing for a box of √2 : 1, and for a squarer one', () => {
    expect(penalty(Math.SQRT2 * H, H)).toBeCloseTo(0, 10)
    expect(penalty(1.2 * H, H)).toBe(0)
    expect(penalty(H, H)).toBe(0)
  })

  it('grows with the cube of the deviation from √2', () => {
    const half = penalty((Math.SQRT2 + 0.5) * H, H)
    const one = penalty((Math.SQRT2 + 1) * H, H)
    const two = penalty((Math.SQRT2 + 2) * H, H)
    expect(half).toBeCloseTo(0.5 ** 3, 6)
    expect(one).toBeCloseTo(1, 6)
    expect(two).toBeCloseTo(2 ** 3, 6)
    // Twice as far from √2 costs eight times as much.
    expect(one / half).toBeCloseTo(8, 4)
    expect(two / one).toBeCloseTo(8, 4)
  })

  it('counts a tall box like a wide one', () => {
    expect(penalty(H, 3 * H)).toBeCloseTo(penalty(3 * H, H), 10)
    expect(penalty(H, 3 * H)).toBeCloseTo((3 - Math.SQRT2) ** 3, 6)
  })

  it('weighs in the composite score, so a single column scores worse than the same elements in a block', () => {
    // Six elements, 40 px apart: one column of six against three rows of two.
    const column: Record<string, C4Node> = {}
    const block: Record<string, C4Node> = {}
    for (let i = 0; i < 6; i++) {
      column[`n${i}`] = node(`n${i}`, 0, i * 140)
      block[`n${i}`] = node(`n${i}`, (i % 2) * 240, Math.floor(i / 2) * 140)
    }
    const tall = computeCompositeScore(column, {})
    const compact = computeCompositeScore(block, {})
    // The column is 200 × 800 (4 : 1), the block 440 × 380.
    expect(tall.aspectPenalty).toBeCloseTo((4 - Math.SQRT2) ** 3, 6)
    expect(compact.aspectPenalty).toBe(0)
    expect(tall.composite).toBeGreaterThan(compact.composite)
    // The penalty alone accounts for at least its weight in the difference of the two.
    expect(tall.composite).toBeGreaterThanOrEqual(tall.aspectPenalty * W_ASPECT)
  })
})

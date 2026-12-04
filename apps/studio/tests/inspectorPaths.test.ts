import { describe, expect, it } from 'vitest'
import type { C4Node, C4Relation } from '@radical/common/c4'
import type { EvidenceEntry } from '@radical/common/check'
import { findInForest, pathForest, pathTree } from '../src/renderer/src/components/inspector/paths'
import { foldedWherePassing, onlyBroken } from '../src/renderer/src/components/inspector/TracePanel'

const node = (id: string, type: string, label: string): C4Node => ({ id, type, label, x: 0, y: 0, width: 200, height: 100 }) as C4Node
const nodes = Object.fromEntries([
  node('need', 'need', 'Pay online'), node('req', 'requirement', 'Take card payments'), node('ok', 'scenario', 'Paying by card'),
  node('red', 'scenario', 'Refunding a card'), node('adr', 'adr', 'Cards through one provider'), node('sys', 'system', 'Shop by card'),
  node('n-ok', 'need', 'Ship quickly'), node('r-ok', 'requirement', 'Ships in a day'), node('s-ok', 'scenario', 'Shipping today'),
  node('n-empty', 'need', 'Track parcels'), node('lone', 'requirement', 'Prints a label'),
].map((n) => [n.id, n]))
const rel = (id: string, relationType: string, sourceId: string, targetId: string): [string, C4Relation] => [id, { id, sourceId, targetId, relationType } as C4Relation]
const relations = Object.fromEntries([
  rel('1', 'derives', 'req', 'need'), rel('2', 'verifies', 'ok', 'req'), rel('3', 'verifies', 'red', 'req'),
  rel('4', 'derives', 'r-ok', 'n-ok'), rel('5', 'verifies', 's-ok', 'r-ok'),
])
const evidence = {
  req: { status: 'broken' }, ok: { status: 'passed' }, red: { status: 'failed' }, adr: { status: 'unverified' },
  'r-ok': { status: 'verified' }, 's-ok': { status: 'passed' }, lone: { status: 'unverified' },
} as unknown as Record<string, EvidenceEntry>
const tree = pathTree(nodes, relations, evidence)

describe('the tree of the Paths tab', () => {
  it('runs as the paths do, what fails first, and a need takes the status of what derives from it', () => {
    expect(tree.roots.map((r) => [r.key, r.status, r.failing])).toEqual([
      ['need', 'broken', 1], ['n-empty', undefined, 0], ['adr', 'unverified', 0], ['n-ok', 'verified', 0], ['~', 'unverified', 0],
    ])
    // Each element counted once; a system is on no path.
    expect(tree.counts).toEqual({ bad: 3, none: 3, ok: 4 })
  })
  it('draws every path at once, a root for each need and ADR and then what is on no path, what fails first', () => {
    const forest = pathForest({ nodes, relations, evidence: { version: 1, testCases: 0, nodes: evidence } as never })
    expect(forest.map((r) => r.id)).toEqual(['need', 'n-empty', 'adr', 'n-ok', 'lone'])
    expect(forest[0].children[0].children.map((c) => c.id)).toEqual(['red', 'ok'])
    // No element is the one asked for: every one picks its own path.
    expect(forest.some((r) => r.target)).toBe(false)
    // What fails is open; a branch where everything passes is folded.
    expect([...foldedWherePassing(forest)]).toEqual(['n-ok'])
    // A need with a requirement not verified yet stays open; it folds once all under it passes.
    const leaf = { id: 's', type: 'scenario', label: 'S', status: 'passed', children: [], results: [{ condition: 'test(t) passed', outcome: 'passed' as const }] }
    const need = (req: string) => [{ id: 'n', type: 'need', label: 'N', status: req === 'verified' ? 'verified' : 'unverified', children: [{ id: 'r', type: 'requirement', label: 'R', status: req, children: [leaf], results: [] }], results: [] }]
    expect([...foldedWherePassing(need('unverified'))]).toEqual(['n/r/s'])
    expect([...foldedWherePassing(need('verified'))]).toEqual(['n'])
    // Only errors: what fails and what leads to it, not what is merely not verified.
    const broken = forest.map(onlyBroken).filter((r) => !!r)
    expect(broken.map((r) => r!.id)).toEqual(['need'])
    expect(broken[0]!.children[0].children.map((c) => c.id)).toEqual(['red'])
  })
  it('finds by words of the name in any order and case, keeping what leads to each match and all under it', () => {
    const forest = pathForest({ nodes, relations, evidence: { version: 1, testCases: 0, nodes: evidence } as never })
    const ids = (roots: ReturnType<typeof pathForest>): string[] => roots.flatMap((r) => [r.id, ...ids(r.children)])
    expect(ids(findInForest(forest, 'CARD refund'))).toEqual(['need', 'req', 'red'])
    expect(ids(findInForest(forest, 'take card'))).toEqual(['need', 'req', 'red', 'ok'])
    expect(ids(findInForest(forest, 'nothing like it'))).toEqual([])
    expect(findInForest(forest, '  ')).toBe(forest)
  })
})

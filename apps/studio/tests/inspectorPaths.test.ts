import { describe, expect, it } from 'vitest'
import type { C4Node, C4Relation } from '@radical/common/c4'
import type { EvidenceEntry } from '@radical/common/check'
import { pathRows } from '../src/renderer/src/components/inspector/paths'

const node = (id: string, type: string, label: string): C4Node => ({ id, type, label, x: 0, y: 0, width: 200, height: 100 }) as C4Node
const nodes = Object.fromEntries([
  node('need', 'need', 'Pay online'), node('req', 'requirement', 'Take card payments'), node('ok', 'scenario', 'Paying by card'),
  node('red', 'scenario', 'Refunding a card'), node('adr', 'adr', 'Cards through one provider'), node('sys', 'system', 'Shop by card'),
].map((n) => [n.id, n]))
const evidence = { req: { status: 'broken' }, ok: { status: 'passed' }, red: { status: 'failed' }, adr: { status: 'verified' } } as unknown as Record<string, EvidenceEntry>
const ids = (filter = {}) => pathRows(nodes, {}, evidence, filter).map((r) => r.id)

describe('the list of the Paths tab', () => {
  it('lists every element a path goes through, what does not pass first, then not verified yet, then what passes, by the order of a path within each', () => {
    // A system is on no verification path.
    expect(ids()).toEqual(['req', 'red', 'need', 'ok', 'adr'])
  })
  it('finds by words of the name in any order and case, and filters by type and by what does not pass', () => {
    expect(ids({ query: 'CARD take' })).toEqual(['req'])
    expect(ids({ query: 'card' })).toEqual(['req', 'red', 'ok', 'adr'])
    expect(ids({ query: 'card', type: 'scenario' })).toEqual(['red', 'ok'])
    expect(ids({ onlyFailing: true })).toEqual(['req', 'red', 'need'])
    expect(ids({ query: 'nothing like it' })).toEqual([])
  })
  it('gives a need the status of the requirements derived from it, so a need whose path is green is not among what does not pass', () => {
    const more = { ...nodes, ...Object.fromEntries([
      node('n-ok', 'need', 'Ship quickly'), node('r-ok', 'requirement', 'Ships in a day'),
      node('n-sub', 'need', 'Ship quickly abroad'), node('r-sub', 'requirement', 'Ships abroad in a week'),
      node('n-bad', 'need', 'Track parcels'), node('r-bad', 'requirement', 'Shows where a parcel is'),
    ].map((n) => [n.id, n])) }
    const rel = (id: string, sourceId: string, targetId: string): [string, C4Relation] => [id, { id, sourceId, targetId, relationType: 'derives' } as C4Relation]
    const relations = Object.fromEntries([rel('1', 'r-ok', 'n-ok'), rel('2', 'n-sub', 'n-ok'), rel('3', 'r-sub', 'n-sub'), rel('4', 'r-bad', 'n-bad')])
    const ev = { ...evidence, 'r-ok': { status: 'verified' }, 'r-sub': { status: 'verified' }, 'r-bad': { status: 'broken' } } as unknown as Record<string, EvidenceEntry>
    const rows = pathRows(more, relations, ev, { onlyFailing: true, type: 'need' })
    // n-ok and n-sub: every requirement under them is verified. n-bad has a broken one. A need with no requirement is not verified.
    expect(rows.map((r) => [r.id, r.status])).toEqual([['n-bad', 'broken'], ['need', undefined]])
  })
})

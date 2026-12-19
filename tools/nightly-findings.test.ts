import { describe, expect, it } from 'vitest'
import type { C4Node } from '@radical/common/c4'
import type { Measurement } from '@radical/common/check'
import type { Finding } from '@radical/crucible/findings'
import { nightlyFindings, nightlyProposal, proposalBody, proposalComment } from './nightly-findings'

// The night's measurements become findings: a condition that does not hold,
// or one the night measured nothing for, once, as radical check reads it.

const NOW = Date.parse('2026-10-31T03:00:00Z')

const NIGHTLY = { cadence: 'triggered', trigger: 'nightly', invocation: 'automated' }

const fitness = (metrics: string, props: Record<string, unknown> = NIGHTLY, id = 'ff', label = 'Large model stays responsive'): C4Node =>
  ({ id, type: 'fitness-fn', label, x: 0, y: 0, width: 0, height: 0, collapsed: false, metrics, max_age: '3d', ...props }) as unknown as C4Node

/** A fitness function the pull-request gate measures, beside the night's. */
const gate = fitness('workspaces.exit_code == 0', { ...NIGHTLY, trigger: 'pull-request' }, 'gate', 'Workspace boundaries')

const measured = (metric: string, value: number): Measurement =>
  ({ metric, value, unit: 'ms', labels: { model: 'radical-20k' }, source: 'json', at: '2026-10-31T02:40:00Z', context: { commit: 'abc12345' } })

/** The nights before NOW, the oldest first, each with its open_ms. */
const nightsOf = (values: number[]): Measurement[][] =>
  values.map((v, i) => [{ ...measured('studio.open_ms', v), at: new Date(NOW - (values.length - i) * 86400e3).toISOString() }])

const CONDITIONS = 'studio.open_ms{model=radical-20k} <= 11000 ms\nstudio.search_key_ms{model=radical-20k} <= 600 ms'

describe('nightly findings', () => {
  it('judges only the fitness functions that run on the night', () => {
    const manual = fitness('studio.open_ms{model=radical-20k} <= 1 ms', { ...NIGHTLY, invocation: 'manual' }, 'manual', 'Manual')
    const weekly = fitness('studio.open_ms{model=radical-20k} <= 1 ms', { ...NIGHTLY, trigger: 'weekly' }, 'weekly', 'Weekly')
    const unclassified = fitness('studio.open_ms{model=radical-20k} <= 1 ms', {}, 'none', 'Unclassified')
    const found = nightlyFindings([fitness(CONDITIONS), gate, manual, weekly, unclassified], [measured('studio.open_ms', 12300), measured('studio.search_key_ms', 240)], [], { trigger: 'nightly', now: NOW })
    expect(found.map((f) => f.title)).toEqual(['Large model stays responsive: studio.open_ms measured 12300 ms, beyond <= 11000 ms'])
  })


  it('makes one for each condition of the night that does not hold, and none for those that hold or run on another trigger', () => {
    const found = nightlyFindings([fitness(CONDITIONS), gate], [measured('studio.open_ms', 12300), measured('studio.search_key_ms', 240)], [], { trigger: 'nightly', commit: 'abc12345def', now: NOW })
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({
      id: 'F-0001', source: 'sense', status: 'open', round: 'nightly', commit: 'abc12345', found: '2026-10-31',
      title: 'Large model stays responsive: studio.open_ms measured 12300 ms, beyond <= 11000 ms',
      rule: 'Fitness function "Large model stays responsive"',
    })
    expect(found[0].detail).toContain('Actual: 12300 ms (model=radical-20k; json')
  })

  it('makes one when the night measured nothing it should have', () => {
    const found = nightlyFindings([fitness(CONDITIONS)], [measured('studio.search_key_ms', 240)], [], { trigger: 'nightly', now: NOW })
    expect(found.map((f) => f.title)).toEqual(['Large model stays responsive: the night measured no studio.open_ms'])
  })

  it('says nothing an open finding already says, and numbers the next one after the last', () => {
    const first = nightlyFindings([fitness(CONDITIONS)], [measured('studio.open_ms', 12300)], [], { trigger: 'nightly', now: NOW })
    const existing: Finding[] = [{ ...first[0], id: 'F-0109' }]
    const again = nightlyFindings([fitness(CONDITIONS)], [measured('studio.open_ms', 12900), measured('studio.search_key_ms', 900)], existing, { trigger: 'nightly', now: NOW })
    expect(again.map((f) => [f.id, f.title])).toEqual([['F-0110', 'Large model stays responsive: studio.search_key_ms measured 900 ms, beyond <= 600 ms']])
    // Fixed, it is said again when it comes back.
    expect(nightlyFindings([fitness(CONDITIONS)], [measured('studio.open_ms', 12900), measured('studio.search_key_ms', 100)], [{ ...existing[0], status: 'fixed' }], { trigger: 'nightly', now: NOW })).toHaveLength(1)
  })

  it('compares a condition against a baseline with the earlier nights, and makes nothing of it while there are none', () => {
    const relative = fitness('studio.open_ms{model=radical-20k} <= baseline + 20%')
    const earlier = nightsOf([4900, 5000, 5000, 6400])
    expect(nightlyFindings([relative], [measured('studio.open_ms', 5500)], [], { trigger: 'nightly', now: NOW }, earlier)).toEqual([])
    const slow = nightlyFindings([relative], [measured('studio.open_ms', 6500)], [], { trigger: 'nightly', now: NOW }, earlier)
    expect(slow.map((f) => f.title)).toEqual(['Large model stays responsive: studio.open_ms measured 6500 ms, beyond the baseline + 20% (baseline 5000 ms, the median of 4; limit 6000 ms)'])
    expect(slow[0]).toMatchObject({ found: '2026-10-31', nights: 2, seen: '2026-10-31' })
    expect(nightlyFindings([relative], [measured('studio.open_ms', 9000)], [], { trigger: 'nightly', now: NOW })).toEqual([])
  })

  it('says once that a metric was not measured, however many conditions are on it', () => {
    const both = fitness('studio.open_ms{model=radical-20k} <= 11000 ms\nstudio.open_ms{model=radical-20k} <= baseline + 20%')
    expect(nightlyFindings([both], [], [], { trigger: 'nightly', now: NOW }).map((f) => f.signature)).toEqual(['sense|ff|studio.open_ms{model=radical-20k} <= 11000 ms|not-measured'])
  })

  it('makes nothing of a jump on one night alone, and a finding on the second in a row', () => {
    const relative = fitness('studio.open_ms{model=radical-20k} <= baseline + 20%')
    const night = (value: number, earlier: number[]): string[] =>
      nightlyFindings([relative], [measured('studio.open_ms', value)], [], { trigger: 'nightly', now: NOW }, nightsOf(earlier)).map((f) => f.signature)
    expect(night(6500, [5000, 5000, 5000])).toEqual([])
    expect(night(6500, [5000, 5000, 5000, 6500])).toEqual(['sense|ff|studio.open_ms{model=radical-20k} <= baseline + 20%|failed'])
    expect(night(6500, [5000, 5000, 6500, 5000])).toEqual([])
    // The night before had nothing to compare with: it says nothing.
    expect(night(6500, [5000])).toEqual([])
    // A fixed limit needs no second night.
    expect(nightlyFindings([fitness(CONDITIONS)], [measured('studio.open_ms', 12000), measured('studio.search_key_ms', 100)], [], { trigger: 'nightly', now: NOW }, nightsOf([5000]))).toHaveLength(1)
  })

  it('judges a condition measured for each element on that element\'s own nights (No lab regression on phones)', () => {
    const phones = fitness('web.lab.lcp.max{device=mobile} <= baseline + 10%', NIGHTLY, 'lab', 'No lab regression on phones')
    const hub = { id: 'hub', type: 'container', label: 'Architecture Hub' } as unknown as C4Node
    const lcp = (element: string, value: number, daysAgo = 0): Measurement =>
      ({ metric: 'web.lab.lcp.max', value, unit: 'ms', labels: { device: 'mobile', element }, source: 'lighthouse-lab-mobile', at: new Date(NOW - daysAgo * 86400e3).toISOString() })
    // Studio is slow on every night, the Hub fast: each against its own.
    const earlier = [4, 3, 2, 1].map((d) => [lcp('studio', 9000, d), lcp('hub', d === 1 ? 4700 : 3800, d)])
    expect(nightlyFindings([phones, hub], [lcp('studio', 9300), lcp('hub', 3900)], [], { trigger: 'nightly', now: NOW }, earlier)).toEqual([])
    const slower = nightlyFindings([phones, hub], [lcp('studio', 9300), lcp('hub', 4750)], [], { trigger: 'nightly', now: NOW }, earlier)
    expect(slower.map((f) => [f.title, f.signature])).toEqual([[
      'No lab regression on phones (Architecture Hub): web.lab.lcp.max measured 4750 ms, beyond the baseline + 10% (baseline 3800 ms, the median of 4; limit 4180 ms)',
      'sense|lab|web.lab.lcp.max{device=mobile} <= baseline + 10%|hub|failed',
    ]])
  })
})

describe('the standing pull request', () => {
  const LIMITS = ['studio.open_ms', 'studio.search_key_ms', 'studio.card_key_ms', 'studio.view_switch_ms'].map((m) => `${m}{model=radical-20k} <= 1000 ms`).join('\n')
  const signature = (metric: string): string => `sense|ff|${metric}{model=radical-20k} <= 1000 ms|failed`
  const waiting = (id: string, metric: string, more: Partial<Finding> = {}): Finding => ({
    id, title: `${metric} is slow`, source: 'sense', status: 'open', rule: 'r', signature: signature(metric), round: 'nightly', found: '2026-10-28', nights: 3, seen: '2026-10-30', steps: [], detail: '', ...more,
  })
  const options = { trigger: 'nightly', now: NOW, run: 'https://ci/run/1' }
  const brief = (f: Finding): unknown[] => [f.id, f.signature.split(/[|{]/)[2], f.found, f.nights, f.seen]

  it('keeps what is found again or could not be judged, takes out what holds, numbers round main', () => {
    const proposed = [
      waiting('F-0110', 'studio.open_ms', { notes: 'The cache is rebuilt on every open.' }),
      waiting('F-0111', 'studio.search_key_ms'),
      waiting('F-0112', 'studio.card_key_ms'),
      // Stated no longer, and decided by a person.
      { ...waiting('F-0113', 'x'), signature: 'sense|ff|studio.gone_ms <= 5 ms|failed' },
      { ...waiting('F-0114', 'y'), signature: 'sense|ff|studio.other_ms <= 5 ms|failed', status: 'intended' as const },
    ]
    // Main took F-0112 since, for a finding of its own.
    const main = [waiting('F-0112', 'z', { source: 'explore', signature: 'explore|r|t', status: 'open' })]
    const tonight = [measured('studio.open_ms', 1500), measured('studio.search_key_ms', 200), measured('studio.view_switch_ms', 1200)]
    const proposal = nightlyProposal([fitness(LIMITS)], tonight, main, proposed, options)
    expect(proposal.findings.map(brief)).toEqual([
      ['F-0110', 'studio.open_ms', '2026-10-28', 4, '2026-10-31'],
      ['F-0114', 'studio.other_ms <= 5 ms', '2026-10-28', 3, '2026-10-30'],
      // Nothing measured tonight: it stays as it was, beside the finding that says so.
      ['F-0115', 'studio.card_key_ms', '2026-10-28', 3, '2026-10-30'],
      ['F-0116', 'studio.card_key_ms', '2026-10-31', 1, '2026-10-31'],
      ['F-0117', 'studio.view_switch_ms', '2026-10-31', 1, '2026-10-31'],
    ])
    expect(proposal.findings[0]).toMatchObject({ notes: 'The cache is rebuilt on every open.', title: 'Large model stays responsive: studio.open_ms measured 1500 ms, beyond <= 1000 ms' })
    expect(proposal.went.map((f) => f.id)).toEqual(['F-0111', 'F-0113'])
    expect(proposal.came.map((f) => f.id)).toEqual(['F-0116', 'F-0117'])
    // A second run on the same night counts no other night.
    expect(nightlyProposal([fitness(LIMITS)], tonight, main, proposal.findings, options)).toMatchObject({ findings: proposal.findings, came: [], went: [] })
    // Merged, they wait on main and are proposed no more.
    expect(nightlyProposal([fitness(LIMITS)], tonight, [...main, ...proposal.findings], proposal.findings, options).findings).toEqual([])
  })

  it('takes out that nothing was measured once it is, on whatever element and with nothing to compare with yet', () => {
    const stated = [fitness('studio.open_ms{model=radical-20k} <= baseline + 20%'), { ...fitness('studio.search_key_ms <= 600 ms'), id: 'other' } as C4Node]
    const none = nightlyProposal(stated, [], [], [], options)
    expect(none.findings.map((f) => f.signature.split('|').at(-1))).toEqual(['not-measured', 'not-measured'])
    const onStudio = (m: Measurement): Measurement => ({ ...m, labels: { ...m.labels, element: 'studio' } })
    const measuredAgain = nightlyProposal(stated, [onStudio(measured('studio.open_ms', 5000)), onStudio(measured('studio.search_key_ms', 900))], [], none.findings, options)
    expect(measuredAgain.went).toEqual(none.findings)
    expect(measuredAgain.findings.map((f) => f.signature)).toEqual(['sense|other|studio.search_key_ms <= 600 ms|studio|failed'])
  })

  it('is empty once every condition holds, and says what came and went', () => {
    const proposed = [waiting('F-0110', 'studio.open_ms'), waiting('F-0111', 'studio.search_key_ms')]
    const slow = nightlyProposal([fitness(LIMITS)], [measured('studio.open_ms', 1500), measured('studio.search_key_ms', 200), measured('studio.card_key_ms', 1700), measured('studio.view_switch_ms', 1)], [], proposed, options)
    const body = proposalBody(slow, options.run)
    expect(body).toContain('| F-0110 | Large model stays responsive: studio.open_ms measured 1500 ms, beyond <= 1000 ms | 2026-10-28 | 4 |')
    expect(body).not.toContain('F-0111')
    expect(proposalComment(slow, options.run)).toBe([
      '**New**', '', '- F-0112 Large model stays responsive: studio.card_key_ms measured 1700 ms, beyond <= 1000 ms', '',
      '**No longer found**', '', '- F-0111 studio.search_key_ms is slow', '', 'https://ci/run/1', ''].join('\n'))
    const fine = ['studio.open_ms', 'studio.search_key_ms', 'studio.card_key_ms', 'studio.view_switch_ms'].map((m) => measured(m, 100))
    expect(nightlyProposal([fitness(LIMITS)], fine, [], slow.findings, options).findings).toEqual([])
    // The same as the night before: nothing to say.
    expect(proposalComment(nightlyProposal([fitness(LIMITS)], [measured('studio.open_ms', 1600), ...fine.slice(1)], [], [waiting('F-0110', 'studio.open_ms')], options))).toBeNull()
  })
})

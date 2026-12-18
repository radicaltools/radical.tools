import { describe, expect, it } from 'vitest'
import { adoptBaselines, checkModel, existingCodeCheckConfig, formatCheckGithub, formatCheckText, ratchetConfig, strictCheckConfig, type CheckConfig, type CheckOptions, type Measurement, type TestCase } from '../src/check'
import { builtInGovernanceMetamodel } from '../src/metamodel'
import type { C4Node, C4Relation, DiagramData } from '../src/c4'

// What the model names as a check and nothing ran is not passed (ADR Not
// checked is not passed): the check says so, as severely as the project's
// rules ask for, and a goal fails only on what was read.

const NOW = Date.parse('2026-12-18T12:00:00Z')
const node = (id: string, type: string, label: string, props: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label, x: 0, y: 0, width: 200, height: 100, collapsed: false, ...props }) as C4Node
const rel = (id: string, relationType: string, sourceId: string, targetId: string, more = {}): C4Relation => ({ id, relationType, sourceId, targetId, ...more }) as C4Relation

/** A model in order: two requirements with a scenario each, and a decision
 *  with a fitness function measured on every pull request. */
const model = (): DiagramData => ({
  metamodel: builtInGovernanceMetamodel(),
  nodes: [
    node('sys', 'system', 'Shop', { external: true }),
    node('need', 'need', 'Brief', { description: 'Shoppers pay by card and get a receipt.' }),
    node('pay', 'requirement', 'Pay', { ears_type: 'ubiquitous', action: 'take the payment' }),
    node('receipt', 'requirement', 'Receipt', { ears_type: 'ubiquitous', action: 'send a receipt' }),
    node('s1', 'scenario', 'Paying', { given: 'a cart', when: 'paying', then: 'paid' }),
    node('s2', 'scenario', 'Receipt sent', { given: 'a payment', when: 'it is taken', then: 'a receipt is sent' }),
    node('adr', 'adr', 'Fast checkout', { status: 'accepted', date: '2026-12-18', context: 'c', decision: 'd', consequences: 'q' }),
    node('ff', 'fitness-fn', 'Checkout time', { characteristic: 'performance-efficiency', scope: 'atomic', cadence: 'triggered', trigger: 'pull-request', invocation: 'automated', metrics: 'checkout.ms <= 300 ms' }),
  ],
  relations: [
    rel('d1', 'derives', 'pay', 'need', { quote: 'pay by card' }), rel('d2', 'derives', 'receipt', 'need', { quote: 'get a receipt' }),
    rel('a1', 'satisfies', 'sys', 'pay'), rel('a2', 'satisfies', 'sys', 'receipt'),
    rel('v1', 'verifies', 's1', 'pay'), rel('v2', 'verifies', 's2', 'receipt'),
    rel('i1', 'implements', 'ff', 'adr'), rel('c1', 'constrains', 'adr', 'sys'),
  ],
})
const VERIFIES = [{ element: 's1', tests: ['tests/pay.test.ts › pays'] }, { element: 's2', tests: ['tests/pay.test.ts › sends a receipt'] }]
const TESTS: TestCase[] = [
  { file: '/repo/tests/pay.test.ts', title: ['pays'], status: 'passed' },
  { file: '/repo/tests/pay.test.ts', title: ['sends a receipt'], status: 'passed' },
]
const measured = (value: number): Measurement[] => [{ metric: 'checkout.ms', value, unit: 'ms', labels: {}, source: 'bench', at: '2026-12-18T11:00:00Z' }] as Measurement[]
const check = (config: CheckConfig = {}, options: CheckOptions = {}, data = model()) =>
  checkModel(data, config, { now: NOW, repository: { file: '.radical/radical.json', implements: [], verifies: VERIFIES }, ...options })
const notRun = (result: ReturnType<typeof check>) => result.findings.filter((f) => f.rule === 'checks-not-run')

describe('checks not run', () => {
  it('a strict model with nothing read fails on one finding for tests and one for measurements', () => {
    const result = check(strictCheckConfig())
    expect(result.ok).toBe(false)
    expect(result.findings.map((f) => [f.rule, f.code, f.severity, f.waiting])).toEqual([
      ['checks-not-run', 'tests', 'error', ['s1', 's2']],
      ['checks-not-run', 'measurements', 'error', ['ff']],
    ])
    expect(result.findings[0].message).toBe('Not checked: 2 scenarios name tests, and no test results were read (--report <reports>, or --from-ci). Goals that wait: requirements-verified, scenarios-passing, named-tests-passing.')
    expect(result.findings[1].message).toContain('1 fitness function states measured values, and no measurements were read')
    expect(result.findings[1].message).toContain('Goals that wait: adrs-verified, fitness-fns-passing.')
    // With both read it passes, and says nothing of it.
    expect(check(strictCheckConfig(), { tests: TESTS, measurements: measured(200) }).findings).toEqual([])
  })

  it('a gate written before the rule fails as its own rules and goals say', () => {
    expect(notRun(check({ rules: { 'test-not-run': 'error' } })).map((f) => f.severity)).toEqual(['error', 'warning'])
    expect(notRun(check({ rules: { 'metric-not-measured': 'error' } })).map((f) => f.severity)).toEqual(['warning', 'error'])
    expect(notRun(check({ goals: { 'requirements-verified': { min: 80 } } })).map((f) => f.severity)).toEqual(['error', 'warning'])
    expect(notRun(check({ goals: { 'adrs-verified': { min: 80 } } })).map((f) => f.severity)).toEqual(['warning', 'error'])
  })

  it('warns on the defaults, within the baseline of the rule, and as check.json says of the rule itself', () => {
    expect(check().ok).toBe(true)
    expect(notRun(check()).map((f) => f.severity)).toEqual(['warning', 'warning'])
    expect(notRun(check({ rules: { 'test-not-run': { severity: 'error', max: 2 } } }))[0].severity).toBe('warning')
    expect(notRun(check({ rules: { 'test-not-run': { severity: 'error', max: 1 } } }))[0].severity).toBe('error')
    expect(notRun(check({ ...strictCheckConfig(), rules: { ...strictCheckConfig().rules, 'checks-not-run': 'off' } }))).toEqual([])
  })

  it('leaves out what runs on another event than the check\'s', () => {
    const nightly = model()
    Object.assign(nightly.nodes.find((n) => n.id === 'ff')!, { trigger: 'nightly' })
    expect(notRun(check({}, { tests: TESTS, trigger: 'pull-request' }, nightly))).toEqual([])
    expect(notRun(check({}, { tests: TESTS }, nightly)).map((f) => f.code)).toEqual(['measurements'])
  })

  it('a goal fails on what was read, and waits for what was not', () => {
    const goals = strictCheckConfig()
    const holds = check(goals, { measurements: measured(200) })
    expect(holds.findings.map((f) => `${f.rule}/${f.code}`)).toEqual(['checks-not-run/tests'])
    expect(holds.goalsNotRun.map((g) => [g.id, g.notRun])).toEqual([['requirements-verified', 'no-report'], ['scenarios-passing', 'no-report'], ['named-tests-passing', 'no-report'], ['tests-bound', 'no-report']])
    expect(holds.metrics.find((m) => m.id === 'fitness-fns-passing')).toMatchObject({ percent: 100, met: true })
    const breaks = check(goals, { measurements: measured(900) })
    expect(breaks.findings.filter((f) => f.rule === 'goal-unmet').map((f) => f.code)).toEqual(['adrs-verified', 'fitness-fns-passing'])
    // The other way round: tests read, nothing measured.
    const tests = check(goals, { tests: TESTS })
    expect(tests.findings.map((f) => `${f.rule}/${f.code}`)).toEqual(['checks-not-run/measurements'])
    expect(tests.goalsNotRun.map((g) => [g.id, g.notRun])).toEqual([['adrs-verified', 'no-measurements'], ['fitness-fns-passing', 'no-measurements']])
    // A scenario with no check is out of reach of any result.
    const unbound = check(goals, { measurements: measured(200), repository: { file: 'r', implements: [], verifies: VERIFIES.slice(0, 1) } })
    expect(unbound.findings.filter((f) => f.rule === 'goal-unmet').map((f) => f.code)).toContain('requirements-verified')
  })

  it('says when goals read results and nothing in the model names a check', () => {
    const bare = model()
    delete (bare.nodes.find((n) => n.id === 'ff') as unknown as Record<string, unknown>).metrics
    const result = check({ goals: { 'requirements-verified': { min: 80 } } }, { repository: null }, bare)
    expect(notRun(result)).toEqual([expect.objectContaining({ code: 'no-checks', severity: 'error', message: 'Nothing in the model names a check, so a goal of check.json cannot be met: requirements-verified.' })])
  })

  it('checks the model alone when asked to', () => {
    const result = check(strictCheckConfig(), { modelOnly: true })
    expect(result.findings).toEqual([])
    expect(result.rules.find((r) => r.id === 'test-not-run')?.notRun).toBe('model-only')
    expect(result.goalsNotRun.every((g) => g.notRun === 'model-only')).toBe(true)
    expect(formatCheckText(result, { folder: 'model', modelOnly: true }).split('\n').at(-1)).toBe('✓ 0 errors, 0 warnings; only the model was checked')
  })

  it('shows no tick while something was not checked, and annotates it on GitHub', () => {
    const last = (text: string) => text.split('\n').at(-1)
    expect(last(formatCheckText(check(), { folder: 'model' }))).toBe('⚠ 0 errors, 2 warnings; not checked: 3 of the scenarios and fitness functions')
    expect(last(formatCheckText(check({}, { tests: TESTS, measurements: measured(200) }), { folder: 'model' }))).toBe('✓ 0 errors, 0 warnings')
    expect(formatCheckGithub(check(strictCheckConfig()), { folder: 'model' })).toContain('::error title=radical check%3A checks-not-run/tests::Not checked: 2 scenarios')
  })

  describe('with recorded reviews', () => {
    const review = (name: string, value: 0 | 1): Measurement => ({ metric: 'review', value, labels: { name }, source: 'review', at: '2026-12-18T10:00:00Z' })
    /** The model with a manual fitness function beside five sensors measure. */
    const reviewed = (): DiagramData => {
      const data = model()
      const ff = data.nodes.find((n) => n.id === 'ff')!
      for (let i = 1; i <= 4; i++) data.nodes.push({ ...ff, id: `ff${i}`, label: `Load ${i}`, metrics: `load${i}.ms <= 300 ms` } as C4Node)
      data.nodes.push({ ...ff, id: 'person', label: 'Security review', trigger: 'release', invocation: 'manual', metrics: 'review(Security review) passed' } as C4Node)
      data.nodes.push({ ...ff, id: 'other', label: 'Legal review', trigger: 'release', invocation: 'manual', metrics: 'review(Legal review) passed' } as C4Node)
      return data
    }
    const metricFindings = (result: ReturnType<typeof check>) => result.findings.filter((f) => f.rule.startsWith('metric-')).map((f) => [f.rule, f.nodeId, f.severity])

    it('one review leaves every other condition waiting in one finding', () => {
      const none = check(strictCheckConfig(), { tests: TESTS }, reviewed())
      expect(notRun(none)[0].waiting).toEqual(['ff', 'ff1', 'ff2', 'ff3', 'ff4', 'person', 'other'])
      const one = check(strictCheckConfig(), { tests: TESTS, measurements: [review('Security review', 1)] }, reviewed())
      expect(notRun(one).map((f) => [f.code, f.severity, f.waiting])).toEqual([['measurements', 'error', ['ff', 'ff1', 'ff2', 'ff3', 'ff4', 'other']]])
      expect(notRun(one)[0].message).toContain('(radical sense run, then --metrics <files>; radical sense review for what a person reviews)')
      expect(metricFindings(one)).toEqual([])
      expect(one.evidence!.nodes.person.status).toBe('passed')
      expect(one.rules.find((r) => r.id === 'metric-not-measured')?.notRun).toBe('no-measurements')
      expect(one.errors).toBe(none.errors)
      // On the defaults: no tick, as without the review.
      expect(formatCheckText(check({}, { tests: TESTS, measurements: [review('Security review', 1)] }, reviewed()), { folder: 'model' }).split('\n').at(-1)).toMatch(/^⚠ 0 errors, \d+ warnings; not checked: 6 /)
    })

    it('a failed review fails, and takes no baseline down', () => {
      const failed = check({ rules: { 'metric-failed': { severity: 'error', max: 3 } } }, { tests: TESTS, measurements: [review('Security review', 0)] }, reviewed())
      expect(metricFindings(failed)).toEqual([['metric-failed', 'person', 'warning']])
      expect(metricFindings(check({}, { measurements: [review('Security review', 0)] }, reviewed()))).toEqual([['metric-failed', 'person', 'error']])
      const config: CheckConfig = { rules: { 'metric-failed': { severity: 'error', max: 3 }, 'metric-stale': { max: 2 }, 'metric-not-measured': { max: 9 } } }
      expect(ratchetConfig(config, check(config, { measurements: [review('Security review', 0)] }, reviewed())).lowered).toEqual([])
    })

    it('says what nothing measured once a sensor\'s measurements are read', () => {
      const result = check({}, { tests: TESTS, measurements: [...measured(200), review('Security review', 1)] }, reviewed())
      expect(notRun(result)).toEqual([])
      expect(metricFindings(result).map(([rule, id]) => `${rule} ${id}`)).toEqual(['ff1', 'ff2', 'ff3', 'ff4', 'other'].map((id) => `metric-not-measured ${id}`))
    })

    it('waits for nothing when reviews decide every condition', () => {
      const data = model()
      Object.assign(data.nodes.find((n) => n.id === 'ff')!, { invocation: 'manual', metrics: 'review(Checkout) passed' })
      const result = check(strictCheckConfig(), { tests: TESTS, measurements: [review('Checkout', 1)] }, data)
      expect(result.findings).toEqual([])
    })
  })

  it('takes no baseline from what was not checked', () => {
    const config = existingCodeCheckConfig()
    expect(adoptBaselines(config, check(config)).config.rules!['checks-not-run']).toBe('error')
    const own: CheckConfig = { rules: { 'checks-not-run': { severity: 'error', max: 5 } } }
    expect(ratchetConfig(own, check(own)).lowered).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'
import { checkModel, strictCheckConfig, type CheckConfig, type CheckOptions, type TestCase } from '@radical/common/check'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import type { C4Node, DiagramData } from '@radical/common/c4'
import { notChecked } from '../src/renderer/src/components/inspector/notChecked'
import { debt, debtCount, toFix } from '../src/renderer/src/components/inspector/toFix'

// What the model names as a check and nothing ran, as the Inspector counts
// it: apart from what is to fix and from debt, and never silent.

const node = (id: string, type: string, props: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label: id, x: 0, y: 0, width: 200, height: 100, collapsed: false, ...props }) as C4Node
const ff = (id: string, trigger: string): C4Node => node(id, 'fitness-fn', { cadence: 'triggered', trigger, invocation: 'automated', metrics: `${id}.ms <= 300 ms` })
const DATA: DiagramData = {
  metamodel: builtInGovernanceMetamodel(),
  nodes: [
    node('pay', 'scenario', { metrics: 'test(tests/pay.test.ts › pays) passed' }),
    node('ship', 'scenario', { metrics: 'test(tests/ship.test.ts › ships) passed' }),
    ff('gate', 'pull-request'), ff('night', 'nightly'),
  ],
  relations: [],
}
const NODES = Object.fromEntries(DATA.nodes.map((n) => [n.id, n]))
const PAID: TestCase[] = [{ file: '/repo/tests/pay.test.ts', title: ['pays'], status: 'passed' }]
const of = (config: CheckConfig, options: CheckOptions) => {
  const check = checkModel(DATA, config, options)
  return { check, waiting: notChecked(check, NODES) }
}

describe('what was not checked', () => {
  it('counts every check that waits when nothing was read, neither to fix nor debt', () => {
    for (const config of [{}, strictCheckConfig()]) {
      const { check, waiting } = of(config, {})
      expect(waiting).toEqual({ tests: ['pay', 'ship'], measurements: ['gate', 'night'], count: 4 })
      expect(toFix(check).some((i) => i.rule === 'checks-not-run')).toBe(false)
      expect(debt(check).warnings.some((g) => g.rule === 'checks-not-run')).toBe(false)
      expect(debtCount(check)).toBe(debt(check).total)
    }
  })

  it('counts what the reports leave out, and not what runs at night once there are measurements', () => {
    const { waiting } = of({}, { tests: PAID, measurements: [] })
    expect(waiting).toEqual({ tests: ['ship'], measurements: ['gate'], count: 2 })
  })

  it('leaves out what To fix lists and what a baseline allows', () => {
    const { check, waiting } = of({ rules: { 'test-not-run': 'error', 'metric-not-measured': { severity: 'error', max: 2 } } }, { tests: PAID, measurements: [] })
    expect(waiting.count).toBe(0)
    expect(toFix(check).map((i) => i.rule)).toContain('test-not-run')
  })
})

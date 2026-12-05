import { describe, expect, it } from 'vitest'
import { Fuzzer, fc, fuzzOptionsFromEnv, parseSuiteSpec, ruleCaseIds, specBindings, specCaseId, specDifferences, suiteFromSpec, type SuiteImplementation, type SuiteSpec } from '../src/index'
import { counterSuite, type CounterAction } from './counter'

/** The counter of counter.ts as a spec and its implementation. */
const counterSpec = (more: Partial<SuiteSpec> = {}): SuiteSpec => ({
  suite: 'counter',
  implementation: 'tests/counter.fuzz.test.ts',
  title: 'the counter keeps its rules',
  worldTitle: 'from {world}',
  worlds: [{ name: 'zero', seed: 11, runs: 25, length: 8 }, { name: 'other', seed: 12, runs: 5, length: 4 }],
  actions: [{ name: 'inc', weight: 4, parameters: { by: '1 to 3' } }, { name: 'double', weight: 1 }, { name: 'undo', weight: 2 }],
  rules: [{ name: 'bounded', verifies: 'scn-1' }, { name: 'undoRestores' }],
  ...more,
})

const counterImplementation = (): SuiteImplementation<CounterAction, null, { n: number; history: number[] }> => {
  const { name: _n, file: _f, rules: _r, actions: _a, worlds: _w, ...run } = counterSuite()
  return {
    ...run,
    actions: { inc: fc.record({ by: fc.integer({ min: 1, max: 3 }) }), double: fc.constant({}), undo: fc.constant({}) },
    rules: ['bounded', 'undoRestores'],
  }
}

describe('suite spec', () => {
  it('reads a spec, and says each thing wrong with one', () => {
    expect(parseSuiteSpec(JSON.stringify(counterSpec())).spec).toEqual(counterSpec())
    const { spec, problems } = parseSuiteSpec({
      suite: 'x',
      worlds: [{ name: 'a', seed: 1, runs: 0, length: 3 }],
      actions: [{ name: 'add', weight: 2 }, { name: 'add', weight: 1 }],
      rules: [],
      worldTitle: 'no placeholder',
    }, 'x.json')
    expect(spec).toBeNull()
    expect(problems).toEqual([
      'x.json: "implementation" names no file.',
      'x.json: world a: "runs" is no whole number of at least 1.',
      'x.json: actions[1]: add is named twice.',
      'x.json: "rules" is empty: a suite checks at least one rule.',
      'x.json: "worldTitle" has no {world}.',
    ])
    expect(parseSuiteSpec('{', 'y.json').problems[0]).toMatch(/^y\.json is no JSON/)
  })

  it('names each rule\'s cases as the tests name them, and binds the rules that verify an element', () => {
    const spec = counterSpec()
    expect(ruleCaseIds(spec, 'bounded')).toEqual([
      'tests/counter.fuzz.test.ts › the counter keeps its rules › from zero: bounded holds',
      'tests/counter.fuzz.test.ts › the counter keeps its rules › from other: bounded holds',
    ])
    expect(specCaseId(spec)).toBe('tests/counter.fuzz.test.ts › the counter keeps its rules › the implementation follows the spec')
    expect(specBindings(spec, '.radical/crucible/suites/counter.json')).toEqual([
      { element: 'scn-1', tests: ruleCaseIds(spec, 'bounded'), from: '.radical/crucible/suites/counter.json (rule bounded)' },
    ])
    // Without a title, the suite's name; without a worldTitle, the engine's default.
    expect(ruleCaseIds(counterSpec({ title: undefined, worldTitle: undefined }), 'bounded')[0]).toBe('tests/counter.fuzz.test.ts › counter › in world zero: bounded holds')
  })
})

describe('suite from its spec', () => {
  it('names each action and rule the spec and the implementation do not share', () => {
    const implementation = { ...counterImplementation(), actions: { inc: fc.constant({ by: 1 }), undo: fc.constant({}), reset: fc.constant({}) }, rules: ['bounded', 'neverNegative'] }
    expect(specDifferences(counterSpec(), implementation)).toEqual([
      'The spec declares actions the implementation does not give: double.',
      'The implementation gives actions the spec does not declare: reset.',
      'The spec declares rules the implementation does not give: undoRestores.',
      'The implementation gives rules the spec does not declare: neverNegative.',
    ])
    expect(() => suiteFromSpec(counterSpec(), implementation)).toThrow(/^counter: The spec declares actions the implementation does not give: double\./)
  })

  it('runs each world with the spec\'s seed, runs and length, and draws only the spec\'s actions', async () => {
    const suite = suiteFromSpec(counterSpec(), counterImplementation())
    expect(suite).toMatchObject({ name: 'counter', file: 'tests/counter.fuzz.test.ts', rules: ['bounded', 'undoRestores'], worlds: { zero: { seed: 11, runs: 25, maxLength: 8 }, other: { seed: 12, runs: 5, maxLength: 4 } } })
    const fuzzer = new Fuzzer(suite, fuzzOptionsFromEnv({}))
    expect(await fuzzer.runWorld('zero')).toMatchObject({ world: 'zero', seed: 11, runs: 25 })
    expect(fuzzer.stats.runs).toBe(25)
    const drawn = fc.sample(suite.actions, { seed: 3, numRuns: 200 })
    expect(new Set(drawn.map((a) => a.a))).toEqual(new Set(['inc', 'double', 'undo']))
    // Weights: inc 4, undo 2, double 1.
    const count = (name: string) => drawn.filter((a) => a.a === name).length
    expect(count('inc')).toBeGreaterThan(count('undo'))
    expect(count('undo')).toBeGreaterThan(count('double'))
  })

  it('fails a world on the rule the implementation breaks, under the spec\'s name', async () => {
    const implementation = counterImplementation()
    const buggy = counterSuite({ bound: true })
    const spec = counterSpec({ worlds: [{ name: 'zero', seed: 7, runs: 60, length: 12 }] })
    const fuzzer = new Fuzzer(suiteFromSpec(spec, { ...implementation, step: buggy.step }), fuzzOptionsFromEnv({}))
    await expect(fuzzer.runWorld('zero')).rejects.toThrow(/bounded/)
    expect(fuzzer.brokenIn('zero')).toEqual(new Set(['bounded']))
  })
})

// ─── A suite from its spec ──────────────────────────────────────────────────
//
// The spec (.radical/crucible/suites/<name>.json) says what a suite runs on,
// does and checks; the implementation gives each action's arguments and
// each rule's check by name, and how a run starts, steps and ends. The
// worlds, seeds, runs and weights come from the spec only.

import fc from 'fast-check'
import type { Action } from './violation'
import { showAction, type FuzzSuite } from './engine'
import type { SuiteSpec } from './suiteSpec'

/** What a suite's TypeScript gives for its spec. */
export interface SuiteImplementation<A extends Action, P = unknown, R = unknown>
  extends Omit<FuzzSuite<A, P, R>, 'name' | 'file' | 'rules' | 'actions' | 'worlds'> {
  /** Each action's arguments, by the action's name; the engine adds the
   *  name as the action's `a`. */
  actions: Readonly<Record<string, fc.Arbitrary<Record<string, unknown>>>>
  /** The rules its steps check (the names they fail with). */
  rules: readonly string[]
}

/** Where the spec and the implementation differ: each action and rule one
 *  names and the other does not, in a sentence. */
export function specDifferences(spec: SuiteSpec, implementation: Pick<SuiteImplementation<Action>, 'actions' | 'rules'>): string[] {
  const out: string[] = []
  const compare = (what: string, declared: string[], given: string[]) => {
    const has = new Set(given)
    const says = new Set(declared)
    const missing = declared.filter((n) => !has.has(n))
    const extra = given.filter((n) => !says.has(n))
    if (missing.length) out.push(`The spec declares ${what} the implementation does not give: ${missing.join(', ')}.`)
    if (extra.length) out.push(`The implementation gives ${what} the spec does not declare: ${extra.join(', ')}.`)
  }
  compare('actions', spec.actions.map((a) => a.name), Object.keys(implementation.actions))
  compare('rules', spec.rules.map((r) => r.name), [...implementation.rules])
  return out
}

/** The suite the engine runs: the spec's worlds, actions with their weights
 *  and rules, done by the implementation. Throws, naming them, when the two
 *  differ. */
export function suiteFromSpec<A extends Action, P, R>(spec: SuiteSpec, implementation: SuiteImplementation<A, P, R>): FuzzSuite<A, P, R> {
  const differences = specDifferences(spec, implementation)
  if (differences.length) throw new Error(`${spec.suite}: ${differences.join(' ')}`)
  const { actions, rules: _rules, ...run } = implementation
  const describe = implementation.describe ?? showAction
  const arbitrary = fc.oneof(...spec.actions.map((s) => ({
    weight: s.weight,
    arbitrary: actions[s.name].map((args) => {
      const action = { ...args, a: s.name } as unknown as A
      // fast-check prints a counterexample with it.
      return Object.defineProperty(action, fc.toStringMethod, { value: () => describe(action), enumerable: false })
    }),
  })))
  return {
    ...run,
    name: spec.suite,
    file: spec.implementation,
    rules: spec.rules.map((r) => r.name),
    actions: arbitrary,
    worlds: Object.fromEntries(spec.worlds.map((w) => [w.name, { seed: w.seed, runs: w.runs, maxLength: w.length }])),
  }
}

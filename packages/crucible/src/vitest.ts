// ─── Crucible: a fuzz suite as Vitest tests ─────────────────────────────────
//
// fuzzSuite registers a case per world, which runs the world, and after it a
// case per rule of that world, which fails when a run of the world broke the
// rule outside the known failures. radical check binds tests by name, so a
// scenario or a fitness function can name one rule of one world. Each
// hardened or fixed finding of the file is a case too, which replays its steps:
// the findings of the project's Crucible settings, unless the file gives them.

import { afterAll, describe, expect, it } from 'vitest'
import { Fuzzer, fuzzOptionsFromEnv, type FuzzOptions, type FuzzSuite } from './engine'
import type { Action } from './violation'
import type { Finding } from './findings'
import { projectFindings, projectSuiteSpec } from './findingFiles'
import { parseSuiteSpec, specTitle, specWorldTitle, type SuiteSpec } from './suiteSpec'
import { specDifferences, suiteFromSpec, type SuiteImplementation } from './specSuite'

export interface FuzzSuiteOptions {
  /** The describe block's title. */
  title: string
  /** A world's case name (default "in world <world>"); its rules' cases add
   *  ": <rule> holds". */
  worldTitle?: (world: string) => string
  /** The settings (default: the FUZZ_* environment variables). */
  options?: FuzzOptions
  /** The project's findings: each hardened or fixed one of this file
   *  becomes a case that replays its steps. Default: the findings folder of
   *  the project's .radical/crucible/crucible.json, found from the folder
   *  the tests run in up. */
  findings?: readonly Finding[]
}

/** Registers the suite's cases; returns the fuzzer, whose summary is logged
 *  after all tests. */
export function fuzzSuite<A extends Action, P, R>(suite: FuzzSuite<A, P, R>, settings: FuzzSuiteOptions): Fuzzer<A, P, R> {
  const options = settings.options ?? fuzzOptionsFromEnv((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {})
  const fuzzer = new Fuzzer(suite, options)
  const worldTitle = settings.worldTitle ?? ((world: string) => `in world ${world}`)
  // Taken now: a suite may silence console.log while it runs.
  const log = console.log.bind(console)
  const long = options.runs !== undefined || options.plan === 'night'
  describe(settings.title, () => {
    for (const world of fuzzer.worlds()) {
      it(worldTitle(world), async () => {
        await fuzzer.runWorld(world)
      }, long ? 24 * 3_600_000 : 600_000)
      for (const rule of suite.rules) {
        it(`${worldTitle(world)}: ${rule} holds`, () => {
          expect(fuzzer.brokenIn(world).has(rule), `a run of ${world} broke ${rule}`).toBe(false)
        })
      }
    }
    for (const regression of fuzzer.regressions(settings.findings ?? projectFindings())) {
      it(regression.name, async () => {
        await fuzzer.replay(regression.world, regression.sequence)
      }, 600_000)
    }
  })
  afterAll(() => log(fuzzer.summary()))
  return fuzzer
}

/** Registers a suite whose spec (.radical/crucible/suites/<name>.json,
 *  imported as JSON) says its worlds, actions and rules, done by
 *  `implementation`, or found by its name (`'invariants'`: the
 *  .radical/crucible/suites/invariants.json of the repository the tests run
 *  in). A first case checks that the two name the same actions
 *  and rules; when they do not, it fails naming them and no world runs. The
 *  cases are named from the spec's title and worldTitle, as radical check
 *  expects them for the rules' bindings. */
export function fuzzSpec<A extends Action, P, R>(spec: SuiteSpec | unknown, implementation: SuiteImplementation<A, P, R>, settings: Omit<FuzzSuiteOptions, 'title' | 'worldTitle'> = {}): Fuzzer<A, P, R> | null {
  let read: ReturnType<typeof parseSuiteSpec>
  try {
    read = typeof spec === 'string' && !spec.trimStart().startsWith('{')
      ? parseSuiteSpec(projectSuiteSpec(spec), `${spec}.json`)
      : parseSuiteSpec(spec)
  } catch (error) {
    read = { spec: null, problems: [(error as Error).message] }
  }
  if (!read.spec) {
    describe('suite spec', () => {
      it('the implementation follows the spec', () => { expect.fail(read.problems.join('\n')) })
    })
    return null
  }
  const s = read.spec
  const differences = specDifferences(s, implementation)
  if (differences.length) {
    describe(specTitle(s), () => {
      it('the implementation follows the spec', () => { expect(differences, `${s.suite}: the spec and its implementation differ`).toEqual([]) })
    })
    return null
  }
  describe(specTitle(s), () => {
    it('the implementation follows the spec', () => { expect(differences).toEqual([]) })
  })
  return fuzzSuite(suiteFromSpec(s, implementation), { ...settings, title: specTitle(s), worldTitle: (world) => specWorldTitle(s, world) })
}

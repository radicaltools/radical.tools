# @radicaltools/crucible

The engine of [Radical Crucible](https://radical.tools): write a fuzz file that checks your
system's rules after every step of random sequences of actions. A failure shrinks to the
shortest sequence that breaks a rule, and `radical fuzz` runs the file, on fixed seeds with
every change and on a random seed at night.

```sh
npm install --save-dev @radicaltools/crucible vitest @radicaltools/cli
```

## A fuzz file

```ts
// tests/cart.fuzz.test.ts
import { fc, type FuzzSuite } from '@radicaltools/crucible'
import { fuzzSuite } from '@radicaltools/crucible/vitest'

type Action = { a: 'add'; price: number } | { a: 'clear' }
interface Run { lines: number[]; total: number }

const suite: FuzzSuite<Action, null, Run> = {
  name: 'cart',
  file: 'tests/cart.fuzz.test.ts',
  rules: ['totalMatchesLines'],
  actions: fc.oneof(
    fc.record({ a: fc.constant('add' as const), price: fc.integer({ min: 1, max: 100 }) }),
    fc.constant({ a: 'clear' as const }),
  ),
  // The models a run starts from, each with the seed and runs of the fixed plan.
  worlds: { empty: { seed: 1, runs: 100, maxLength: 20 } },
  prepare: () => null,
  start: () => ({ lines: [], total: 0 }),
  step(run, action, ctx) {
    ctx.actions.push(action)
    if (action.a === 'add') {
      run.lines.push(action.price)
      run.total += action.price
    } else {
      run.lines = []
      run.total = 0
    }
    ctx.trace.push(`${action.a}: total ${run.total}`)
    const sum = run.lines.reduce((a, b) => a + b, 0)
    if (sum !== run.total) ctx.fail({ rule: 'totalMatchesLines', detail: `${run.total}, not ${sum}`, differences: [] })
  },
}

fuzzSuite(suite, { title: 'cart' })
```

It reports a test case for each world and one for each rule of each world (`in world empty:
totalMatchesLines holds`), which `radical verify` can bind to a scenario or a fitness function.

## The parts of a fuzz file

- `name`: the suite's name, shown in its summary and its findings.
- `file`: the fuzz file's path from the repository's top. Findings name it, and it is how a
  finding knows which file replays it.
- `rules`: every rule a step checks. Each rule becomes a test case in each world.
- `actions`: what can be done, as a [fast-check](https://fast-check.dev) arbitrary (`fc` is
  exported). Each run draws a random sequence of them.
- `worlds`: the states a run can start from. Each world has its own `seed`, number of `runs` and
  `maxLength` (the longest sequence) for the fixed plan. `radical fuzz night` draws a new seed
  and runs more.
- `prepare(world)`: runs once per world, before its runs: a server, a fixture, anything the runs
  share.
- `start(world, prepared, ctx)`: the start of one run. It returns the run's state.
- `step(run, action, ctx)`: does one action, then checks the rules. It adds the action to
  `ctx.actions` and what happened to `ctx.trace` (the trace becomes the steps of a finding), and it
  calls `ctx.fail({ rule, detail, differences })` when a rule breaks. That ends the run.
- `end(run, ctx)`: optional. Runs after each run, failed or not: stop a server, delete a file.
- `known`: optional. Failures you know about and have not fixed yet, each with a note. A run that
  breaks a rule in a known way passes, so a known bug does not hide a new one.

`radical crucible init` writes a starter fuzz file like the one above, plus the settings to run
it.

## Findings replay by themselves

`radical fuzz --survey` records each new way a rule breaks as a finding, a file such as
`.radical/crucible/findings/F-0001.md`. When a finding is hardened or fixed, its fuzz file
replays its steps as a test of its own, `<id> stays fixed: <title>`. The test fails until the bug
is fixed.

`fuzzSuite` finds the findings by itself. It looks for `.radical/crucible/crucible.json` starting
in the folder the tests run in and going up, then reads the findings folder named there. To pass
the findings yourself, give `fuzzSuite` a `findings` option.

The package works with Vitest 3.2 and Vitest 4.

## Running it

List the file in `.radical/crucible/crucible.json`:

```json
{
  "findings": ".radical/crucible/findings",
  "fuzz": [{ "file": "tests/cart.fuzz.test.ts", "cwd": "." }]
}
```

```sh
npx radical fuzz                  # the fixed seeds
npx radical fuzz night            # a random seed and 2000 runs of each world
npx radical fuzz --survey         # goes on after each failure, and records each new one as a finding
npx radical fuzz --replay F-0003  # runs a finding again
```

## Entry points

- `@radicaltools/crucible`: `Fuzzer`, `fc` (fast-check), `differences`, `RuleBroken`,
  `fuzzOptionsFromEnv`, `mulberry32`, `sequentialIds`, `manualTimers`, and the findings' parsing.
- `@radicaltools/crucible/vitest`: `fuzzSuite` registers a suite as test cases.
- `@radicaltools/crucible/findings`: `readFindings` and `writeFinding`, for the finding files.

MIT licensed.

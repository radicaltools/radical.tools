# @radicaltools/crucible

The engine of [Radical Crucible](https://radical.tools): write a fuzz file that checks your
system's rules after every step of random sequences of actions. A failure shrinks to the
shortest sequence that breaks a rule, and `radical fuzz` runs the file, on fixed seeds with
every change and on a random seed at night.

```sh
npm install --save-dev @radicaltools/crucible vitest @radicaltools/cli
```

## A suite: its spec and its implementation

A suite is written twice: a spec in JSON says what it runs on, what can be done and what must
hold, and a fuzz file implements it. The spec is the source of truth: the worlds, their seeds
and runs, and the actions' weights come from it, and a run fails when the two name different
actions or rules. Studio shows the spec in its Crucible place, and `radical check` counts a
rule's test cases as the verification of the scenario the rule names.

The spec, `.radical/crucible/suites/cart.json`:

```json
{
  "suite": "cart",
  "implementation": "tests/cart.fuzz.test.ts",
  "description": "A shopping cart: lines added and cleared, its total kept.",
  "worlds": [{ "name": "empty", "seed": 1, "runs": 100, "length": 20, "description": "An empty cart." }],
  "actions": [
    { "name": "add", "weight": 3, "description": "Adds a line.", "parameters": { "price": "1 to 100" } },
    { "name": "clear", "weight": 1, "description": "Empties the cart." }
  ],
  "rules": [{ "name": "totalMatchesLines", "description": "The total is the sum of the lines.", "verifies": "<id of a scenario>" }]
}
```

The fuzz file that implements it, `tests/cart.fuzz.test.ts`:

```ts
import { fc, type SuiteImplementation } from '@radicaltools/crucible'
import { fuzzSpec } from '@radicaltools/crucible/vitest'
import spec from '../.radical/crucible/suites/cart.json'

type Action = { a: 'add'; price: number } | { a: 'clear' }
interface Run { lines: number[]; total: number }

const implementation: SuiteImplementation<Action, null, Run> = {
  // Each action's arguments, by its name in the spec.
  actions: {
    add: fc.record({ price: fc.integer({ min: 1, max: 100 }) }),
    clear: fc.constant({}),
  },
  // The rules a step checks, by their names in the spec.
  rules: ['totalMatchesLines'],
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

fuzzSpec(spec, implementation)
```

`fuzzSpec` also takes the suite's name instead of the spec (`fuzzSpec('cart', implementation)`):
it then reads `.radical/crucible/suites/cart.json` of the repository the tests run in, found from
their folder up, for a fuzz file that cannot import a file outside its package.

It reports a case that checks the implementation against the spec (`the implementation follows
the spec`), a test case for each world, and one for each rule of each world (`in world empty:
totalMatchesLines holds`). The describe block is named by the spec's `title` (default: the
suite's name) and a world's case by its `worldTitle` (default `in world {world}`).

## The spec

- `suite`, `implementation`, `description`: the suite's name (in summaries and findings), the
  fuzz file from the repository's top, and what it is about.
- `worlds`: the states a run can start from, each with the `seed`, number of `runs` and `length`
  (the longest sequence) of the fixed plan. `radical fuzz night` draws a new seed and runs more.
- `actions`: what can be done, each with its `weight` (how often it is drawn against the others)
  and, for a reader, its `parameters`.
- `rules`: what must hold after every step, each with the id of the model's scenario or fitness
  function it `verifies`.

## The implementation

- `actions`: each action's arguments as a [fast-check](https://fast-check.dev) arbitrary (`fc`
  is exported), by the action's name; the engine adds the name as the action's `a`.
- `rules`: the rules its steps check, by their names in the spec.
- `prepare(world)`: runs once per world, before its runs: a server, a fixture, anything the runs
  share.
- `start(world, prepared, ctx)`: the start of one run. It returns the run's state.
- `step(run, action, ctx)`: does one action, then checks the rules. It adds the action to
  `ctx.actions` and what happened to `ctx.trace` (the trace becomes the steps of a finding), and it
  calls `ctx.fail({ rule, detail, differences })` when a rule breaks. That ends the run.
- `end(run, ctx)`: optional. Runs after each run, failed or not: stop a server, delete a file.
- `known`: optional. Failures you know about and have not fixed yet, each with a note. A run that
  breaks a rule in a known way passes, so a known bug does not hide a new one.

`radical crucible init` writes a starter spec and the fuzz file that implements it, plus the
settings to run it. A suite without a spec still runs: `fuzzSuite(suite, { title })` takes its
name, file, rules, actions (one arbitrary) and worlds in TypeScript.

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
- `@radicaltools/crucible/vitest`: `fuzzSpec` registers a suite from its spec and
  implementation as test cases; `fuzzSuite` one written in TypeScript only.
- `@radicaltools/crucible`: also `parseSuiteSpec`, `suiteFromSpec`, `specDifferences`, and the
  case names of a spec's rules (`ruleCaseIds`).
- `@radicaltools/crucible/findings`: `readFindings` and `writeFinding`, for the finding files.

MIT licensed.

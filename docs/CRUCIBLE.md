# Radical Crucible

Radical Crucible tests the product itself, beyond what a scenario's test can
say: `radical fuzz` checks the system's rules under random sequences of
actions, `radical harden` turns a finding into a test that is bound to the
model, and `radical explore` runs the mechanical parts of an exploratory round
in which agents use the product as a user would. All three are commands of the
`radical` CLI (`apps/cli`), driven by the repository's `.radical/crucible/crucible.json`
(`crucible.json` at the root before `.radical/`), found from the folder you run them
in; its paths are from the repository's root. Findings are files in the findings folder (`.radical/crucible/findings/F-0001.md`).

`radical crucible init` sets Crucible up in a repository, and
`radical crucible status` says where it stands. An agent reaches all of it
through the MCP server's `crucible_*` tools (see
[Crucible over MCP](#crucible-over-mcp)).

The cycle is deterministic by design. Every step is a command whose result
depends only on the repository, except two: exploring the product, and
writing a fix. Those need an agent, and a command checks each of them after:
`radical explore verify` re-runs every script an agent hands back, and
`radical harden --gate` checks every fix.

## How a cycle runs

A cycle finds bugs, re-runs each before anyone reads it, records it, fixes it
with a test that fails without the fix, checks that test, and binds it to the
model. The CLI does what needs no judgement, agents search and fix, the
maintainer decides.

```
 the model: requirements and scenarios say what must hold
        │
        ▼
 SEARCH     radical fuzz      random sequences of actions on the store,
                              the rules checked after every step
            radical explore   agents use the product as a user would,
                              each run in an area of its own
        │
        ▼
 CONFIRM    explore verify    every script of a run re-run on a fresh page
        │
        ▼
 RECORD     explore record    .radical/crucible/findings/F-NNNN.md, open
                              (a question waits for the maintainer)
        │
        ▼
 FIX        a fix round       agents in parallel worktrees, the test first
        │
        ▼
 GATE       harden --gate     fails without the fix, passes with it,
                              passes several runs at once
        │
        ▼
 BIND       the model         the test named by its scenario, the
                              requirement's text updated; the finding fixed
        │
        ▼
 CI         radical check     every test the model names exists and passes
```

1. **An exploratory round** (the `crucible-explore` skill).
   `radical explore prepare` builds the product once and gives every run a
   folder, ports and a prompt with its area. The round's brief names what
   changed since the last round, in the code and in the model, the open
   findings, the rules and the form of the report. The agent session starts
   one agent per run. Each writes Playwright scripts, looks for what no test
   describes, changes nothing in the repository, and ends with a report whose
   JSON block holds at most three findings.
2. **Confirm and record.** `radical explore verify` serves the run's build
   (Studio and the Hub) and runs every script again; what a script does not
   show does not reach the maintainer. `radical explore record` writes each
   finding with its steps, expected and actual, the commit, and a copy of its
   script and screenshot. A question (which behaviour is meant?) is asked of
   the maintainer; the decision is written into the finding, and into the
   model with the fix.
3. **A fix round** (the `crucible-fix` skill). The findings are grouped so
   that groups touch few files in common, and each group gets a git worktree
   and a branch. For each finding an agent writes the test, checks that it
   fails for the finding's reason, fixes the cause (and the same pattern
   elsewhere), and gates the test. E2E tests run one worktree at a time,
   through a lock: the suite uses fixed ports.
4. **The gate.** `radical harden --gate --test "<file> › <describe> › <name>"`
   copies the source files changed since the base aside and sets them back:
   the test must fail. It puts them back: the test must pass. Then it must
   pass several runs at once, so a flaky test does not reach CI. For an e2e
   test the runner's `build` is made before each of the first two runs, and
   the runs at once are one Playwright run. The working tree is left as it
   was, also after Ctrl+C; nothing is ever stashed.
5. **Merge, model, CI.** The group branches are merged into one and checked
   as CI checks them (typecheck, the test reports, the full e2e suite). One
   writer updates the model: each new test named by its scenario, each
   requirement whose behaviour changed rewritten. Each finding is set to
   `fixed` with its test, and `radical check` makes sure every test the model
   names exists and passes. The branch is pushed when the maintainer agrees.

A finding's status:

| Status | Meaning |
|---|---|
| `open` | a confirmed bug |
| `question` | waits for the maintainer's decision |
| `hardened` | has a test bound to a scenario (a fuzz finding, by its own steps) |
| `fixed` | fixed, with its test |
| `intended` | decided to be meant, written down in an ADR or a requirement |

Who does what:

| Part | Done by |
|---|---|
| Builds, ports, briefs, re-runs, records, the gate | the CLI (`radical explore`, `radical harden`) |
| Searching and fixing | agents, one per run or per group |
| Grouping, merging, the model, CI, the report | the agent session that runs the cycle |
| Questions, starting a round, pushing | the maintainer |

Round 170–175 (2026-10-22) is an example. Six runs found 27 confirmed
findings. Eight groups fixed them, with 63 new tests, and the fixes went in
as one pull request (#245). The round also found what the gate could not yet
do for e2e tests, which #247 adds.

## radical crucible

`radical crucible init` sets Crucible up in the repository:

- `.radical/crucible/crucible.json`, with the findings folder and one fuzz file;
- `.radical/crucible/suites/counter.json`, the spec of an example suite: one
  world, two actions, one rule;
- the fuzz file itself, `tests/example.fuzz.test.ts` (or `.mjs` when the
  repository has no `tsconfig.json`; `--file` names another): a counter with
  one world, one action and one rule, which passes as it is;
- `.radical/crucible/rounds/` in `.gitignore`.

A file that is already there is kept as it is, and init says so. It installs
nothing and needs no network: it prints the `npm install --save-dev` line for
the packages `package.json` does not list yet. Then change the counter into
your system's actions and rules, and run `radical fuzz`.

`radical crucible init --explore` (`crucible_init` with `explore: true`) also
writes the `explore` settings of an exploration round and the `runners` of
`radical harden`, found from the repository's files only, so the same
repository always gets the same settings:

| Setting | Found from |
| --- | --- |
| `explore.build` | the `build` script of the root `package.json`, run with the lockfile's package manager (npm, pnpm, yarn) |
| `explore.copy`, `explore.serve` | Vite in the dependencies: a copy of its `outDir` (from `vite.config.*`, else `dist`) served by `vite preview`; else Next: `next start`; else the `start` script with `PORT` set to the run's port |
| `explore.brief` | `docs/EXPLORATORY-TESTING.md`, `EXPLORATORY-TESTING.md` or `README.md`, the first there is |
| `explore.known` | `docs/IMPROVEMENTS.md`, `docs/KNOWN-ISSUES.md`, `KNOWN-ISSUES.md`, those there are |
| `explore.model` | `.radical/model`, when there is one |
| `runners` | `@playwright/test` with a `testDir` in `playwright.config.*`: a runner for that folder, with the build, and a `repeat` command when it starts a `webServer`; Jest without Vitest: a runner for every other test |

Settings that have no `explore` get it added, their other keys kept; settings
that have one are kept as they are. Init lists what each setting was found
from, what it could not find (no server, no brief), to fill in by hand, and
what to check: no build script (a round then builds nothing, right for a
product that needs no build) and whether the start script listens on `PORT`.

`radical crucible status` prints the settings file, each fuzz file and whether
it exists, the findings counted by status with the open ones listed, and the
last exploration round, each suite spec with its worlds, actions and rules
(or what is wrong with it), and whether there are explore settings. `--json` gives the same for a program (the MCP
server's `crucible_start` reads it). Exit status: 0 done, 2 no settings.

## radical fuzz

A test of a scenario proves that one sequence of actions works. A fuzz file
checks the system's rules wherever an action can break them: it does random
sequences of actions (add, delete, drag, undo, reload, an agent's write, …)
and checks the rules after every step (Undo gives back the state before, a
reload changes nothing, nothing points at nothing, …).

A fuzz file is written with the engine,
[`@radicaltools/crucible`](https://www.npmjs.com/package/@radicaltools/crucible)
(`apps/crucible` bundles `packages/crucible`). `radical fuzz` runs the fuzz files
`.radical/crucible/crucible.json` lists:

```json
{
  "findings": ".radical/crucible/findings",
  "fuzz": [{ "file": "packages/ui/tests/invariants.test.ts", "cwd": "packages/ui" }]
}
```

Each file runs with `npx vitest run` in its `cwd`, or with its own command.

A suite has a spec, `.radical/crucible/suites/<name>.json`, and the fuzz file
implements it (ADR "Fuzz suite spec in .radical/crucible"). The spec says what
the suite runs on (its worlds, each with the seed, runs and longest sequence
of CI), what can be done (its actions, each with its weight and parameters)
and what must hold after every step (its rules, each with the id of the
scenario or fitness function it verifies). The fuzz file gives each action's
arguments and each rule's check by the spec's names (`fuzzSpec(spec,
implementation)`); a case `the implementation follows the spec` fails, naming
them, when the two name different actions or rules, and then no world runs.
`radical check` counts a rule's cases as the verification of the element the
rule names, as if `.radical/radical.json` bound them, and reports a rule that
names an element the model does not have and a spec that cannot be read. This
repository's own suite is `.radical/crucible/suites/invariants.json`: 3
worlds, 30 actions, 11 rules, each rule verifying a scenario of Product
principles.

A fuzz file names its worlds (the models a run starts from, each with the seed
and the number of runs CI uses), its actions, its rules and its known
failures. It reports a test case for each world, and one for each rule of each
world (`undoRestores holds`), so a scenario or a fitness function can name one
rule in its Metrics and `radical check` finds it.

| Option | What it does |
|---|---|
| `[plan]` | `ci` (default): each file's fixed seeds and runs, the same sequences every time. `night`: a random seed (the summary says which) and 2000 runs of each world. |
| `--world`, `--seed`, `--runs`, `--length` | One world of each file, a seed, the runs of each world, the longest sequence of actions. |
| `--survey` | Goes on after each failure, and writes each one whose signature (its rule, its last action and the shape of what differs) no finding has yet as an open finding. |
| `--replay <id>` | Runs a finding again with its world, seed, path and length, without shrinking: after a fix, or on another commit. |
| `--no-known`, `--no-shrink` | Known failures filter nothing (does one still happen?); the first failure is reported as found. |
| `--report <dir>` | A Vitest JSON report of each file, for `radical check --report`. |
| `--config <file>` | The settings. Default: the repository's `.radical/crucible/crucible.json`. |

A failure shrinks to the shortest sequence that breaks the rule, and names
the rule, each step as it resolved and what differs, with the seed and path
that replay it. A known failure (a bug not fixed yet, described in the fuzz
file by its rule, its last action, the actions before it and the paths of
what differs) ends its run quietly, so CI stays green until the fix; the
summary says how often each was hit, and which no run hit any more.

A finding holds the rule, the signature, the fuzz file, world, seed, path and
length, the commit and the day, then the steps and what differs. It starts
`open`; a test bound to a scenario makes it `hardened`, the fix `fixed`, a
decision that the behaviour is meant `intended`.

Exit status: 0 every file passed, 1 one failed, 2 `radical fuzz` could not run.

A fuzz file replays its hardened and fixed findings without code of its own:
`fuzzSuite` looks for `.radical/crucible/crucible.json` from the folder the
tests run in up, and reads the findings folder it names. A `findings` option
of `fuzzSuite` overrides that.

## radical harden

A finding is done when a test that fails on it is bound to the model.

For a finding of a fuzz file, the test is its own steps:
`radical harden F-0003 --scenario "Undo is exact"` marks it hardened, and from
then on the fuzz file replays its shrunk sequence as a test case of its own
(`F-0003 stays fixed: …`), once, without the known failures, so it fails until
the bug is fixed. With `--scenario` it binds that test to the scenario in the
repository's `.radical/radical.json` (as `radical verify` does); it never
changes the model's files. A finding from an exploration has
no steps to replay: its test is written by hand, then gated.

`radical harden --gate` checks a test before it is bound, the way a fix should
be checked: with the source files changed since the base commit set back to
it (`--base`, by default where the branch left `origin/main`), the test must
fail; with them put back, it must pass; and it must pass several runs at once
(`--runs`, 5 by default), so a flaky test does not reach CI. Give a finding
(`radical harden --gate F-0003`) or any test
(`--test "apps/e2e/tests/studio/views.spec.ts › …"`). Tests, findings and
`.radical/crucible/crucible.json` are not set back, and the working tree is left as it was,
whatever happens: interrupted, it stops the test, puts the changed files back
and ends with status 2. A test runs through the runner `.radical/crucible/crucible.json` gives
for its folder, else with `npx vitest run` in its package:

```json
"runners": [{ "files": "apps/e2e/", "cwd": "apps/e2e",
              "command": ["npx", "playwright", "test", "{file}", "-g", "{name}", "--reporter", "line"],
              "build": [["npm", "run", "build:web"], ["npm", "run", "build:hub"]],
              "repeat": ["npx", "playwright", "test", "{file}", "-g", "{name}",
                         "--repeat-each", "{runs}", "--workers", "{runs}", "--reporter", "line"] }]
```

A test of a build (an e2e test runs the web build) needs that build made
from the files it runs on: the runner's `build`, run from `.radical/crucible/crucible.json`'s
folder, is made before the run without the fix and before the run with it.
Its `repeat` makes the runs at once one run of that command (`{runs}` the
number), for tests whose runs cannot go side by side, as Playwright's web
servers on fixed ports cannot. Name the test with its describe blocks when it
has them (`"<file> › <describe> › <name>"`): Vitest's `-t` and Playwright's
`-g` get the title with its parts joined by spaces, as they match it.

A stage in which no test ran fails the gate, and says so: the name matches
no test, or the test was skipped. This holds for runners that count their
tests (Vitest, Playwright, Jest). A runner of the project's own may print
anything, so for it the gate goes by the exit status alone.

Exit status: 0 done (the gate passed), 1 the gate failed, 2 `radical harden`
could not run or was interrupted.

## radical explore

What no rule can say (where the camera goes, what a label says, what a user
expects to see) is found by exploration: agents use the product as a user
would, each in its own area, briefed by a document of the project's that says
how to tell that something is wrong (`docs/EXPLORATORY-TESTING.md` here).
`radical explore` does the parts of a round that need no judgement; a coding
agent's session starts the agents and talks to you (in this repository, the
`crucible-explore` skill of Claude Code).

- `radical explore prepare --runs 5 --areas "layout under edits; milestones and undo"`
  builds the project once (the builds `.radical/crucible/crucible.json` names), copies what the
  runs need into the round's folder (`.radical/crucible/rounds/round-70-74/`), so that
  a rebuild during the round changes nothing for them, and gives each run a
  folder, ports of its own (4570, 4670 and 4770 for run 70) and a prompt with
  its area. The round's brief names the commit, what changed since the last
  round, the open findings, the setup, the rules and the form of the report.
- `radical explore verify 70 "f1-row.mjs 2" "f2-undo.mjs"` serves run 70's
  build on its ports, runs each reproduction script from the run's folder,
  shows what it printed and its exit status, and stops the servers, so every
  finding is re-run before anyone reads it. A script exits 1 while the bug
  shows and 0 when it does not, and says which in a line (`REPRODUCED: yes`
  or `REPRODUCED: no`); verify judges each by both, the line first (a script
  that throws exits 1 too), says when they disagree, and lists the scripts
  that show the bug and those that do not.
- `radical explore record run-70/REPORT.md` writes the findings of a run's
  report (its JSON block) to the findings folder, as `open` or, for a
  question to decide, `question`, each with a copy of its script, the helpers
  it imports and the screenshot it names. A script that names absolute paths
  of the repository or the round runs only where the round ran: record warns
  about each one.

`.radical/crucible/crucible.json`'s `explore` says how: the brief, the documents of known
issues, the model folder, the builds, what to copy, the commands that serve a
run's build (each with `{port}`, `{hubPort}` or `{otherPort}` and `{build}`,
and the port it answers on), the first port, and rules of the project's for
every run.

A project with no build can copy itself whole (`"build": [], "copy": { "app": "." }`):
the copy leaves out the rounds folder and every `.git` folder.

## Crucible over MCP

The MCP server (`@radicaltools/mcp`) has a tool for each step. Each tool runs
one command of the `radical` CLI in the model's repository and returns what it
printed and its exit status, unchanged. It uses the repository's own
`node_modules/.bin/radical`, else the CLI of the server's version through
`npx`. One Crucible command runs at a time in a repository.

| Tool | Runs |
|---|---|
| `crucible_start` | `radical crucible status --json`, then the steps of a cycle |
| `crucible_init` | `radical crucible init` |
| `crucible_fuzz` | `radical fuzz` (plan, survey, world, seed, runs, or a finding to replay) |
| `crucible_finding` | reads a finding's file; without an id, `radical crucible status` |
| `crucible_harden` | `radical harden`, with `gate: true` the gate, with `scenario` the binding |
| `crucible_explore_prepare` | `radical explore prepare` |
| `crucible_explore_verify` | `radical explore verify` |
| `crucible_explore_record` | `radical explore record` |

`crucible_start` returns the same steps every time, in order: set up, fuzz,
explore (an agent step, optional), read the findings, fix (an agent step),
harden and gate, bind, check. The server's `crucible` prompt starts a cycle
with them, as a slash command in Claude Code. An agent picks the next step;
the command does it.

## Crucible in Studio

Studio's activity rail has a *Crucible* button beside the Inspector's, for a
model opened by its repository's folder (the desktop app, or a browser folder
picked at the repository). It reads the findings folder that
`.radical/crucible/crucible.json` names, with the same parser the CLI writes
with (`@radical/crucible/format`): the left panel counts them by status and
source, each a filter, and in place of the view a table lists them with the
one picked shown whole and its replay and harden commands.

In Designer a person may set a finding's status to `open`, `question` or
`intended` and write its notes there; Viewer only shows them. Studio writes the file with only those changed, and
only while it holds the text the edit started from; else it writes nothing
and shows the file as it is. `hardened` and `fixed` are never offered: only
`radical harden` sets them, after a test failed without the fix.

The place has two tabs: *Findings* and *Suites*. *Suites* lists the specs of
`.radical/crucible/suites`; the one picked shows its description and
implementation, its worlds (seed, runs, longest sequence), its actions (weight
as a bar, parameters, what each does) and its rules (what must hold, the
element each verifies as a link that shows it in the model, and the findings
open on it). A spec that cannot be read says why.

## In this repository

- `npm run fuzz` runs the fuzz files of `.radical/crucible/crucible.json`.
- The `crucible-explore` skill runs an exploratory round; the `crucible-fix`
  skill fixes a set of findings in parallel worktrees, each fix gated by
  `radical harden --gate`.
- Findings live in `.radical/crucible/findings`.

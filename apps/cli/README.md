# radical CLI

The `radical` command line for Radical Markdown model folders.

## Install

Requires Node.js 20.11 or later and Git for `diff` and `hooks`.

```sh
npm install -g @radicaltools/cli
radical --help
radical check path/to/model
```

Or run it without a global install:

```sh
npx @radicaltools/cli check path/to/model
```

## radical setup

Connects your coding agents to a model folder, step by step:

```sh
npx @radicaltools/cli setup            # asks for the folder, the agents and the hooks
npx @radicaltools/cli setup --client claude-code --client codex --yes
```

No Node.js yet? Start from an empty folder with the launcher, which finds Node.js or
downloads it, then runs the CLI:

```sh
mkdir my-system && cd my-system
curl -fsSLO https://radical.tools/radical.sh && sh radical.sh setup      # macOS, Linux
curl.exe -fsSLO https://radical.tools/radical.cmd && radical.cmd setup  # Windows
```

The launcher (`radical.sh`, `radical.cmd`) takes Node.js 20.11 or later with `npx`
beside it from the `PATH`, else from `~/.radical/node`. With neither, it asks (or takes
`--yes`) and downloads the latest Node.js 24 for the platform from nodejs.org into
`~/.radical/node`, checked against its SHA-256 sum. It runs any command:
`sh radical.sh check`, and `sh radical.sh mcp --folder …` runs the MCP
server without asking anything. `radical setup` run through it pins its version line
(`default_version`, `DEFAULT_VERSION` in `radical.cmd`) to the CLI's, makes `radical.sh`
executable, and has every agent and the git hooks start the server and the CLI through
it, so they find the same Node.js. Commit it with the model; `RADICAL_VERSION=latest sh
radical.sh setup` moves the project to the latest release. `RADICAL_HOME` and
`RADICAL_NODE_MIRROR` change where Node.js goes and where it comes from.

1. **Node**: checks the version (20.11 or later).
2. **Folder**: a missing or empty folder becomes a new model (`--metamodel radical`, the
   default, or `c4`); a folder that holds other files and no `radical.md` is refused.
3. **Agents**: adds the MCP server for the folder to each agent's configuration, pinned
   to the CLI's version (`@radicaltools/mcp@<version>`), keeping every other entry.

   | Agent | File | Names |
   | --- | --- | --- |
   | Claude Code (`claude-code`) | `.mcp.json` at the top of the repository | `npx`, the folder by its path from the top |
   | VS Code (`vscode`) | `.vscode/mcp.json` at the top of the repository | `npx`, `${workspaceFolder}/<folder>` |
   | Claude Desktop (`claude-desktop`) | `claude_desktop_config.json` in the app's settings folder | `npx` by its absolute path, node's directory on `PATH`, the absolute folder |
   | Cursor (`cursor`) | `~/.cursor/mcp.json` | as Claude Desktop |
   | Codex (`codex`) | `~/.codex/config.toml` (or `$CODEX_HOME`) | as Claude Desktop, in `[mcp_servers.<name>]` |

   The project files are meant to be committed, so teammates get the server too. A user
   file is copied to `<file>.bak` before it changes. An entry that is already there is
   left alone; another server of the same name is replaced only when you say so
   (`--name <name>` adds this one beside it).
4. **Hooks**: `radical hooks install` for the folder, so Studio's *Changes on branch*
   has the branch's base (`--no-hooks` leaves them alone). Outside a git repository it
   asks, in a terminal, to start one in the working directory first.
5. **Check**: the checks of `--status` for the folder (`--no-check` skips them).

In a terminal each question shows its default; press Enter to take it. Without a
terminal, or with `--yes`, it asks nothing: the folder `architecture`, the agents it
finds installed, the hooks in a repository. `--dry-run` prints every change and writes
nothing. Exit status: 0 set up and checked, 1 a step or a check failed, 2 it could not run.

**Several models.** One server serves one folder. To connect more models to the same
agents, run setup once per folder with a name of its own:

```sh
radical setup payments/architecture --name radical-payments
radical setup billing/architecture  --name radical-billing
```

The agent sees each server's tools under its name (in Claude Code
`mcp__radical-payments__get_model_summary`), so they never collide; a name that says
which model it is helps the agent pick the right one. Without `--name` the second setup
finds `radical` taken and replaces it, asking first in a terminal (with `--yes`, it does not ask). Keep one server per folder: two
servers writing the same folder get in each other's way (Studio on the same folder is
fine).

### radical setup --status

Checks what an agent needs to work on a model folder, and changes nothing:

```sh
npx @radicaltools/cli setup --status architecture
sh radical.sh setup --status                       # through the launcher
```

It reports Node and the CLI's version; whether the folder reads as a model and the git
hooks save its base; every agent configuration that holds a Radical MCP server, with the
folder it serves, a command or folder that is not there, and a server pinned to another
version than the CLI's; then it starts each server configured for the folder, with the
agent's own command, arguments and environment, and asks it for `get_model_summary`
over stdio. `--no-start` only reads the configurations; `--timeout <s>` (default 120,
as npx may download the package first) limits each server. Without a folder it checks
the working directory, or `architecture` in it, when it holds a model, else every Radical
server configured. `--status` takes no option that would change something.
Exit status: 0 nothing is broken (warnings, marked `!`, allowed), 1 something is
(marked `✗`), 2 it could not run.

## radical export confluence

Export a particular wiki view from a Radical Markdown model folder. The full
view is exported, including its filter chain (for example, requirements with
their verifying scenarios), readable requirement sentences, Markdown fields
and links between elements. The last focused page and Single/Multi page reading
mode do not truncate the export. Local exports are complete documents.
Publishing defaults to a **page tree**: a landing page, requirement pages,
then their verifying scenario pages (or the selected view's own hierarchy).
A shared element has one page beneath its first parent and links from every
other parent. `--structure document` publishes one document instead.

Studio and the CLI use the same pure `@radical/common/wikiDocument` content
builder for view scope, hierarchy, visible fields, requirement prose and
relationships. React renders editors; the CLI serializes the document and
publishes it through the Confluence adapter.

Find a view and preview it without Confluence credentials:

```sh
radical export confluence --list-views
radical export confluence --view "Specification" --format html --output wiki-preview.html
radical export confluence --view "Specification" --format markdown --output wiki.md
```

`--view` accepts an exact view ID or an unambiguous name. `--format storage`
(the default) produces Confluence storage XHTML; `markdown` produces a portable
document and `html` a standalone browser preview. Without `--output`, local
exports go to stdout. Output files must be outside the model folder; existing
files are never overwritten. `--source-url` adds a link back to the source
model or Studio wiki, and `--title` overrides the document/page title.

To publish to Confluence Cloud, set `CONFLUENCE_URL`, `CONFLUENCE_EMAIL` and
`CONFLUENCE_API_TOKEN` in your shell or CI secret environment, then run:

```sh
radical export confluence --view "Specification" --publish --space-id 123 --parent-id 456
```

Use the numeric space ID, not its key. `--parent-id` is optional. `--url` can
override `CONFLUENCE_URL`; use a site URL such as `https://company.atlassian.net`
or `https://company.atlassian.net/wiki`. Use an Atlassian API token suitable
for basic authentication at that site and an account that can read and
create/update pages in the space.

To use a token kept under another environment variable name, add
`--token-env TEST_WORKSPACE_ATTLASIAN_KEY` (or your chosen variable name).

The command creates a landing page with the wiki's name, then finds and
refreshes it on subsequent runs. Every element page carries its own export
marker. Stable element-to-page IDs live in small content-property buckets
on the landing page, so renames preserve page IDs and publication can resume
on another computer. Publication first creates or recovers every destination,
preserving existing bodies and marking new pages as publication in progress.
Once all destinations exist, it fills their linked content and writes the
landing page last. Up to four writes run concurrently, with checkpoints
between batches. A failed run prints the landing page ID for resuming with
`--page-id 789`. A title collision with a handwritten page fails without
changing it. Updates verify ownership, use the current Confluence version
and report concurrent-edit conflicts. Rate-limit responses get bounded retries;
uncertain network failures are not retried automatically.

To move an existing managed export under another page, pass its root page
ID with `--parent-id`; its children follow it:

```sh
radical export confluence --view "Specification" --publish --page-id 789 --parent-id 456
```

Use a destination parent in the same Confluence space. Changing the view's
hierarchy also moves its managed element pages on the next publication.
Elements removed from the view are reported and their old pages are retained.

**Radical remains the source of truth.** Publishing replaces the managed
page's body, including edits made to that body in Confluence. It does not
import Confluence changes, write source model files, or delete pages. A
source-of-truth notice and optional source link sit at the bottom of every
exported page, in a native Confluence Info panel (a note in HTML previews and
a blockquote in Markdown). Unchanged element pages
are skipped when their source hash and published Confluence version match.
Exports made by the earlier single-pass publisher are refreshed once to resolve
their forward links before unchanged pages can be skipped again.
Switching from tree to document leaves previously published child pages in
place. Absolute HTTP(S) image URLs are preserved; local
images and interactive mockup wireframes are not uploaded, and the command
reports unsupported assets. Data Center is not supported in this version.

Exit status: 0 exported/published, 2 could not export/publish. Credentials
are not accepted as command-line arguments or included in error output.
The transport follows Atlassian's [Cloud page API](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/).

## radical hub

The Hub a project takes its concern packs from: hub.radical.tools, or the one
its `.radical/radical.json` names (`"hub": "https://hub.example.com"`). Studio
and the MCP server read the same one.

```sh
radical hub                                  # which Hub, and how many packs
radical hub use https://hub.example.com      # write it to radical.json
radical hub use default                      # back to hub.radical.tools
radical hub trust                            # accept the one the repository names
radical hub copy our-hub                     # the packs of a Hub into a folder
radical hub build our-hub                    # check them and write their list
```

A pack's text goes into the model and to your agent, so a Hub other than
hub.radical.tools is read only once you accepted it on this computer. In CI
the entry in the repository is enough. `build` makes a folder a Hub that any
web server can serve over https; for Studio in the browser the server has to
send `Access-Control-Allow-Origin` for https://studio.radical.tools.

`radical check` reads the Hub each time it runs. When the Hub does not answer
it uses the packs read last (the model's `.state/hub.json`) and says from when
they are; with none it reports `hub-not-read`: open decisions were not
checked. `RADICAL_HUB` names the Hub of a project that names none, for tests
and work on a Hub.

## radical implement

Says where the repository builds an element of the model, in
`.radical/radical.json`, which the repository's sensors (`element.paths` in
their `--context`), `radical check` and Studio's element card read.

```sh
radical implement "Orders API" --path services/orders-api
radical implement 8c66e024-… --path apps/cli --path apps/cli-shared
radical implement "Orders API"            # where it is built
radical implement "Orders API" --remove
radical implement 8c66e024-… --remove     # an element the model no longer has
```

The element is its id or its name (an element of another model of the
federation, as fetched, too); a name two elements share needs the id. Paths
are from the working directory and kept from the repository's root; they
replace the element's paths. An element without an entry is built where its
nearest parent with one is. `--remove` also takes out an entry whose element
the model no longer has, by its id or name (`radical verify --remove` too).
The file is the one `radical check` reads: found from the model folder up to
the repository's root, else a new one in the repository's `.radical/` (outside
a repository, beside the model folder), where the MCP server and Studio write
it too. Keys the command does not know (`$schema`, an `owner`) stay.

## radical diff

```sh
radical diff path/to/model [--since <ref>] [--format json]
```

Lists what changed in the model folder since its version in git: the
elements and relations added, removed and changed, uncommitted edits
included, with each changed field's old and new value and each element's
place and relations (the component that satisfies a requirement, the
scenarios that verify it, the ADRs that constrain it). Only the model is
compared; views, positions, sizes and folding are left out. By default it
compares with the merge base of the current branch and the default branch
(`origin/main`, else `main`), so it shows every model change on the branch;
`--since HEAD` shows what changed since the last commit. The MCP server's
`get_changes` tool gives the same list to an agent that implements the
change. Exit status: 0 the list was written, 2 it could not be made (not a
git repository, an unknown ref).

`--save-base` also writes the model at the base (its elements and relations,
the commit, the branch and the time) to `.state/base.json` in the folder,
out of git like the rest of `.radical/`. Studio has no git: it compares the
open model with that file as it is edited and shows the changes with
Changes on branch, in the list of views, on the properties card and in the
Inspector. `--quiet` prints nothing.

When the base is saved: a checkout (`post-checkout`), a commit
(`post-commit`), a pull or merge (`post-merge`), a rebase or an amend
(`post-rewrite`) once `radical hooks install` has added the hooks; an
agent's `get_changes` without `since`; and `radical diff --save-base` by
hand. A fetch, a reset or a stash saves nothing. Committing on a branch keeps
the base (the list is the whole branch); after the merge, switching to
`main` and pulling empties it. `--save-base --since HEAD` makes the last
commit the base, to list only what is not committed.

## radical hooks

```sh
radical hooks install path/to/model
```

Adds one marked line to the repository's `post-checkout`, `post-commit`,
`post-merge` and `post-rewrite` hooks that runs `radical diff <folder> --save-base --quiet`, so
the base Studio compares with follows the branch checked out, and then
`radical check <folder> --from-ci --quiet --detach`, which fetches the test
results of CI for the commit checked out in the background (a command of its
own, its output closed: a CLI built before `--from-ci` still saves the
base, and without the GitHub CLI nothing is fetched). What it found, or why
it found nothing, is kept in the model folder's `.state/ci-fetch.json`, which
the Inspector and `radical setup --status` show; CI has to keep its test
reports as artifacts (see *Test results from CI*). The line goes
right after the hook's `#!` line, where an `exit` or `exec` further down
cannot skip it; what the hooks already do stays. Each model folder of the
repository has a line of its own, a second install adds nothing (or brings
the line up to date when the CLI or node moved), and the line never fails
the git command. A hook written in another language than sh (Python, say)
is left as it is: the command exits 2 and says what to call from it.
It runs the CLI that installed it, with the `node` on the PATH, else the one
that installed it. In this repository `npm run hooks` builds the CLI,
installs the hooks for `.radical/model/` and saves its base once.

## radical federation

```sh
node apps/cli/dist/index.js federation fetch [path/to/model] [--quiet] [--detach]
```

One model across many repositories. A model folder names the models it
depends on in `deps.json`:

```json
{
  "name": "payments",
  "dependencies": [
    { "name": "orders", "repo": "git@github.com:acme/orders.git", "path": ".radical/model", "ref": "v2.3.0" }
  ]
}
```

`repo` is a git address or a path relative to the model folder, `path` the
model folder in that repository, `ref` a branch, tag or commit, or `latest`
(the newest version tag, else the default branch, at each fetch).

`fetch` fetches each dependency at its ref into the cache (`$RADICAL_CACHE`,
else the user's cache directory; one bare partial clone per repository, so
only the model files are downloaded), and the models it depends on in turn
(a model pinned twice at the nearest pin: the folder's own `deps.json`
first). It writes their elements, relations and views, each with
`origin: "<name>@<commit>"`, into `.state/federation.json` in the model
folder, out of git. Studio and the MCP server open the model folder itself
and show them beside its own, read-only; they never write them into the
folder. Without a `deps.json` there is nothing to fetch (exit 0). `--quiet`
prints nothing, `--detach` fetches in the background and returns at once:
`radical hooks install` runs `fetch --quiet --detach` after a checkout, a
commit, a pull and a rebase. With a `deps.json`, `radical check` checks the
model composed with its dependencies (see below).

## radical check

```sh
radical check path/to/model
```

Checks one model folder and prints what it finds:

- **the folder**: a valid `radical.md`, JSON sidecars that parse, no git
  conflict markers, node files with an id and a type, no duplicate ids, and
  views, sequences and slides that point at things the model has;
- **the metamodel**: the Validation list Studio shows and `get_issues`
  returns over MCP, with the same severities;
- **completeness**: requirements verified by a scenario, satisfied by an
  element, derived from a need; needs with requirements; accepted ADRs with
  a fitness function and their date, context, decision and consequences;
  fitness functions linked; scenarios and fitness functions that state their
  checks, in conditions that read.

With test reports it also checks that the tests the model names passed, and
with measurements that the values it holds to were met (see below). `radical check --list-rules` lists every rule and every metric a goal can
be set for. It reads the files only and never writes the model.

With a `deps.json` the model is checked composed with the models it names,
at their pinned refs: its relations to their elements hold, one to an element
no model has is the error `rel-end-missing`, and what is found about their own
elements is left to their check. It names the dependencies and commits
(`federation` in the JSON). `--alone` checks the folder without them.

A model that names tests or measured values and was given no results to read
is not passed: `checks-not-run` says how many scenarios and fitness functions
were not checked, once for the tests and once for the measurements, and the
last line has `⚠` or `✖`, never `✓`. It is an error when `check.json` makes
`test-not-run` (for tests) or `metric-not-measured` (for measurements) an
error, or sets a goal that waits for the results; else a warning. Without
`--report` or `--from-ci` the check reads the test results an earlier check
kept beside the model, and says when they were read. `--model-only` checks
the model alone, for a repository with no tests or a hook before a commit:

```sh
radical check path/to/model --model-only
```

A bound test whose file the repository does not have is the error
`test-file-missing`, with or without results.

Exit status: 0 no errors (warnings allowed), 1 errors, 2 the check could not
run. `--format json` prints the result as JSON, `--format github` as GitHub
Actions annotations.

### Config

`check.json` in the model folder (or `--config <file>`) sets
rules by id, or one kind of metamodel issue by `metamodel/<code>`:

```json
{
  "rules": {
    "metamodel": "error",
    "adr-incomplete": "off",
    "requirement-without-scenario": { "severity": "error", "max": 104 }
  }
}
```

With `max`, up to that many findings pass as warnings and one more fails the
check, so an existing model can adopt a rule before every gap is closed.
`--ratchet` lowers each `max` to the count found now and writes the config
back; it never raises one. A rule that did not run keeps its `max`: the
`test-*` rules without `--report` (the output marks them `–` and "not run";
`--ratchet` and `--adopt` do not read the results kept beside the model),
every rule but the folder's when the folder is no model. In a repository
that judges only its part of a model kept in a repository of its own
(`"model": { "repo": … }` in `.radical/radical.json`), the model's
`check.json` holds the whole model's baselines: `--ratchet` refuses to lower
them (exit 2), and lowers only a config of the repository's own named with
`--config`. With `--alone` or `--trigger`, which leave part of the model out
(the models `deps.json` names, the metric conditions of other events),
`--ratchet` lowers no baseline (exit 2).

### Goals

`goals` sets the least share, in percent, of a metric: requirements with a
scenario, accepted ADRs with a fitness function, and with `--report`
requirements and ADRs verified, scenarios passing, tests the model names, …
(`--list-rules` lists them all):

```json
{
  "goals": {
    "requirements-with-scenario": { "min": 85 },
    "requirements-verified": { "min": 80 }
  }
}
```

A metric below its goal is a finding of `goal-unmet`, an error unless the
config sets that rule (or `goal-unmet/<metric>`) otherwise. A metric of the
test reports counts only with `--report`. Where `max` says how many gaps a
rule may have, a goal says how much of the model must be covered, so it keeps
its meaning as the model grows.

### Tests no scenario names

`test-unbound` lists, per test file, the tests no scenario or fitness function
names. It looks only at the files its `include` matches, so that unit tests of
internals stay out of it; a scenario has to name a test by its title or its
describe block, since a fitness function that names a whole file or directory
(`apps/e2e/tests`) is an umbrella over many behaviours. The files are the
repository's, so they are set in its `.radical/radical.json`, and the rule's
severity in the model's `check.json` (one there from before still counts,
with the warning `repository-settings-in-model`):

```json
{ "tests": { "include": ["apps/e2e/**"], "exclude": ["**/known-issues.spec.ts"] } }
```

`--verbose` and the Inspector list the titles of those tests.

### Tests and evidence

The model names no test: the repository binds its tests to the model's
scenarios and fitness functions in `.radical/radical.json` ("verifies"), and
a scenario or fitness function passes when every test bound to it passed and
its `metrics` (metric conditions only) hold. A test is named as Vitest and
Playwright print it, from the repository's root, its parts joined by `›`
(Vitest's `>` is read too, and `radical verify` keeps it with `›`; the
project Playwright or Vitest prints before the file, `[chromium] › ` or
`|unit| `, and the line and column after it, `:2:3`, are left out):

```sh
radical verify "Prints JSON" --test "apps/cli/src/cli.test.ts › radical check › prints the result as JSON"
radical verify "Forge files its stages" --test "apps/e2e/tests/studio/forge.spec.ts › Forge files each stage into its view"
radical verify "Placement" --test "packages/layout/tests/geometry.test.ts › createBatchPlacer"
radical verify "E2E regression" --test apps/e2e/tests
radical verify "Prints JSON"                     # its tests
radical verify "Prints JSON" --drop "<test>"     # take one off
```

A test may be bound to a scenario or fitness function of another model of
the federation (a consumer contract test): it is this repository's, so
`radical check` judges it with the model's own (a failed or missing test is
an error here), and `--trace` shows that scenario's path, with the other
model's requirement above a failed one broken, as the check says. Before any
results, `--trace` lists the tests bound to each scenario and fitness function
with no outcome yet.

`radical check` warns about a scenario the repository must verify (an
element it builds satisfies its requirement) that has no test bound and no
metric condition (`scenario-not-verified-here`), and about a test still
named in Metrics (`model-names-tests`; it still counts, and `radical setup`
moves such tests into the file). An id names the test whose title it ends, otherwise every test in the
describe block it starts; one without a title names every test in a file or
directory. File paths match by suffix, so absolute paths in a report and
workspace-relative ones in a JUnit file both do. `go test` reports a test's
package and never its file: a test of a `_test.go` file is found by its file's
folder and its name (`core/access/memo_test.go › TestRead` in the package
`github.com/acme/notes/core/access`; a subtest as `TestRead/private_memo`),
and a Go file named without a test matches nothing.

```sh
npx vitest run --reporter=json --outputFile=reports/unit.json
npx playwright test --reporter=json > reports/e2e.json
gotestsum --junitfile reports/go.xml ./...          # Go
radical check model --report reports --evidence evidence.json
```

`--report` takes Vitest or Jest JSON, Playwright JSON and JUnit XML, or a
directory of them (its .json and .xml files), and may be repeated.

In this repository `npm run test:reports` runs every workspace's tests and
leaves a report per workspace in `reports/`, the e2e suite adds
`reports/e2e.json`, `npm run sense:pull-request` leaves the measurements in
`reports/metrics`, and `npm run check:architecture -- --metrics reports/metrics`
checks the local `.radical/model/` model against them. CI keeps `reports/` as the
`test-reports` artifact (and `reports/e2e.json` in `e2e-report`). A named
test that failed or is gone from the report of its file (renamed, deleted)
is an error; one that was skipped, or whose file no report has, a warning.
The text output sums up how many requirements, scenarios, ADRs and fitness
functions the reports verify. `--evidence` writes that status per element
as JSON (`verified`, `broken`, `unverified` for requirements and ADRs;
`passed`, `failed`, `stale`, `not-run`, `no-checks` for scenarios and
fitness functions, with each condition's outcome); it never writes into the
model.

With `--report` the command also keeps the test cases it read in the model
folder's `.state/test-results.json` (out of git, like the rest of
`.state/`). Studio's Inspector perspective reads them and the model's
`check.json`, and runs the same check on the model as it is edited: Model
quality and Implementation show the result by dimension, and Settings edit
`check.json` (goals, severities, baselines), marking a change that loosens
the gate.

### Test results from CI

```sh
radical check path/to/model --from-ci
```

reads the test reports of CI instead of `--report`. Test results never go
into git, since a commit cannot hold the results of its own tests; CI runs
every suite on every pull request and keeps the reports as artifacts. The
command finds, with the GitHub CLI (`gh`, signed in), the nearest commit in
HEAD's first-parent history that a completed GitHub Actions run tested; a
commit merged from a pull request (a squash merge has no run of its own)
stands for the pull request's head. For each artifact it takes the latest
completed run that kept it, downloads it, and reads the `.json` and `.xml`
test reports in it. Which artifacts hold reports is set in the repository's
`.radical/radical.json` (`check.json`'s still counts):

```json
{ "ci": { "artifacts": ["test-reports", "e2e-report"] } }
```

(every artifact of the run without it). **CI has to keep the reports as
artifacts of the run**: reports kept elsewhere (S3, say) are not found. A
GitHub Actions step after the tests:

```yaml
- uses: actions/upload-artifact@v4
  if: always()          # failed tests are results too
  with:
    name: test-reports  # as "ci": { "artifacts": [...] } names it
    path: reports/      # the Vitest/Jest/Playwright JSON or JUnit XML,
                        # and the radical sense --out files
```

The results are kept in
`.state/test-results.json` with the commit they stand for, the runs, when
each ran and how many commits HEAD is past it, which the Inspector's *Tests*
chip shows (*· CI*, or *· local* for results read with `--report`); the same
runs a second time download nothing. Results read with `--report` at that
commit or a later one are kept, and checked. The `radical-metrics/1` files
in the artifacts (what `radical sense --out` wrote in CI) are added to
`.state/measurements.json` as `--metrics` adds them, each with the run and
commit in its context (`ci.run`, `ci.commit`), so metrics measured in CI
reach Studio too. `--quiet` prints nothing; `--detach` starts the check in
the background and returns, as the git hooks of `radical hooks install` do
after every checkout, commit, pull and rebase.

What each fetch found is kept in `.state/ci-fetch.json`, with `--quiet` too:
the runs and what was read, or why nothing was (no `gh`, no run with
artifacts, no test report in them). The Inspector marks its *Tests* chip
when the last fetch found no test results and says what it said, and
`radical setup --status` prints the last fetch.

### A check that keeps nothing

```sh
radical check path/to/model --report broken.json --no-keep
```

`--no-keep` reads the reports and measurements given and judges with them,
but writes nothing beside the model: neither `.state/test-results.json` nor
`.state/measurements.json`, nor the Hub's packs in `.state/hub.json` (nor, with
`--from-ci`, `.state/ci-fetch.json`).
For a check used as a gate whose verdict Studio should not show, such as a
test of the gate on a deliberately broken report. `--evidence`, `--ratchet`
and `--adopt` still write the file they name.

### Measured values

A condition can also hold a value to a threshold, which a sensor measures:

```
api.latency.p95{env=staging} <= 300 ms
workspaces.exit_code == 0
```

`<metric>{<labels>} <op> <number> [unit]`, with `< <= > >= == !=`. It is
judged by the latest measurement of the metric whose labels include the
condition's; units of one kind convert (ms and s, KB and MB). The element's
`combine` says how its conditions make its status (`all`, the default;
`any`; `at least N`), and `max_age` (`7d`, `12h`) how old a measurement may
be: an older one is stale, and never passes.

`radical check` reads the measurements kept in the model folder's
`.state/measurements.json`, and with `--metrics <file|dir>` the
radical-metrics/1 files another job wrote, which it adds there. A condition
that does not hold is an error (`metric-failed`); a stale one
(`metric-stale`) or one nothing measured (`metric-not-measured`) a warning
(while nothing but reviews was read, those wait in `checks-not-run` instead);
a line that reads as no condition, or a unit that does not convert, an error
(`metric-invalid`).

## radical sense

Measures with a sensor adapter and keeps the values beside the model, for
the conditions above. A sensor only measures: it takes no threshold and
exits 0 whatever it measured, 2 when it could not measure.

```sh
radical sense command --name workspaces -- node tools/check-workspaces.mjs
radical sense json k6-summary.json --metric 'api.latency.p95=/metrics/http_req_duration/p(95)@ms' --label env=staging
radical sense json coverage-summary.json --metric 'coverage.lines=total.lines.pct@%' --out reports/metrics/coverage.json
radical sense sarif reports/sarif
radical sense npm-audit --accepted npm-accepted.json
```

- `command [--name <metric>] -- <command…>`: the command's exit code
  (`<metric>.exit_code`) and duration in seconds (`<metric>.duration`).
- `json <file> --metric <metric>=<path>[@<unit>]`: a number from a JSON file,
  by dotted keys with `[index]` or a JSON pointer starting with `/`.
- `sarif <file>|<dir>…`: the findings of static analysers (CodeQL, ESLint
  through a formatter, Semgrep, …) counted per tool: `sarif.findings{tool=…}`
  (open), `sarif.security`, `sarif.quality`, `sarif.suppressed` and
  `sarif.suppressed.unjustified` (in the code, without a reason). A failed
  analysis measures nothing.
- `npm-audit [--accepted <file>]`: the advisories `npm audit` reports, each
  once, per scope: `npm.vulnerabilities{scope=production|development}`,
  `npm.vulnerabilities.severity{scope=…,severity=…}` and others. The file
  lists those accepted, each with a reason and the last day it holds.
- `--folder <dir>`: the model folder (default: the working directory); the
  values go into its `.state/measurements.json`, the latest of each metric
  and labels.
- `--out <file>`: a radical-metrics/1 file instead, for `radical check
  --metrics` in another job.
- `--label k=v` labels every measurement (conditions match labels);
  `--context k=v` says where it was measured (a commit, a run).
- `--log <file>` keeps what the command a sensor runs printed. Without it the
  output is dropped, never shown: it can hold secrets, and a terminal is also
  a CI log and an agent's transcript.

`radical sense run --trigger <event> --out <dir>` measures what the model
says: the measure lines of every automated fitness function triggered on the
event. Continual and temporal ones have no event and are not run.

```sh
radical sense run --trigger deploy --dry-run
radical sense run --trigger deploy --out reports/metrics --log sensor-logs
```

A sensor of `.radical/sensors/sensors.json` runs with your rights, once for
each element its fitness function's ADR constrains. `--dry-run` shows each
command, the file that names it and those elements, and runs nothing; read a
change to `sensors.json` as you read one to a workflow. After a run, each
condition nothing measured is named, with the metrics its sensors gave.

An adapter for another tool is one module in `src/sensors/` with the
`SensorAdapter` interface, one line in `src/sensors/registry.ts` and a fixture
of its tool's real output; `src/sensors/contract.test.ts` runs every adapter on
its fixture and checks that it writes valid radical-metrics/1 and takes no
threshold. Pull requests welcome.

## radical assay

Radical Assay finds the model in existing code (experimental). `extract` is
its deterministic part: it reads the facts of each code repository in the
directories given, each with its file and line, and writes no model; an agent
turns the facts into one over MCP (`assay_start`, see the MCP server's
README).

```bash
radical assay extract ../shop                 # every repository in ../shop
radical assay extract orders storefront --report storefront=reports/unit.json
radical assay extract . --json                # the facts and links as JSON
radical assay extract ~/handover/billing.zip  # code handed over as an archive
```

A directory is a repository when it has a `.git`; one that is not stands for
the repositories directly inside it, or is a folder of code itself when it
holds none. A directory of nothing but folders is searched three levels down. A
`.zip` file is unpacked into `.radical/assay/unpacked/` first, without any
`.git` folder it holds (and refused whole when an entry would land outside
it). A folder of code is left as it was: its facts go to
`.radical/assay/facts/` of the current directory. Nothing is fetched or
cloned. For each repository it reads, from the files git lists:

- units, wherever they are: npm packages, Nx projects (`project.json`),
  Composer projects (PHP, Laravel), Maven and Gradle projects, Go modules (or
  main packages before modules), .NET projects and SQL Server database
  projects (`.sqlproj`), Python projects, VB6 projects, and a folder with a
  Dockerfile no manifest claims (not a `.devcontainer`, nor one that copies
  other units' projects: it builds them, nor a runner image whose compose
  service mounts a unit's folder: that service runs the unit); not a
  workspace's root (a `pyproject.toml` without `[project]`, a `go.mod` with
  no Go code of its own) nor a library vendored in `wwwroot/lib`; each an app, a library or tests,
  with its stack and the frameworks it names;
- each unit's dependencies, and its references to other units by path (a
  .NET `ProjectReference`, also those `Directory.Build.props` and
  `.targets` add by conditions on the project's name and path, a VB6
  `Reference=*\A…vbp`, a Gradle `project(':x')`, a Go `replace` to a
  folder);
  a VB6 reference to a COM binary another unit builds counts as one;
- solutions and VB6 groups (`.sln`, `.vbg`);
- what runs: the services of docker-compose files, Kubernetes manifests and
  .NET Aspire AppHosts, each built from a unit or running a database, queue,
  cache or observability image, with what it depends on or references;
- calls: OpenAPI operations, gRPC services (`.proto`) with the units that
  register and call them, and addresses in code and configuration (a URL or
  `host:port` naming another unit or service, `lb://name`, a host given as a
  default or named in a variable such as `${CART_HOST}`, a local port only
  one unit listens on or publishes from compose, a gateway's `serviceId`, a
  Feign client's name); a Spring Cloud Config server's files are read as the
  configuration of the applications they are named for, its
  `application.yml` as every client's (a client library's settings only for
  units depending on that library); a gRPC client a library's function makes
  is a client of each unit calling that function; a migrator or seeder
  another service depends on is no call of it; a VB6 socket's host and port and a
  connection string's server and database are followed through the
  constants, variables, record fields and INI settings that hold them;
- data: the databases connection strings name (ADO and OLE DB, ODBC, JDBC,
  .NET, PDO, Go's MySQL driver, database URLs, a `.env` file's
  `DB_CONNECTION` (or Laravel's default connection) and `DB_DATABASE`, a
  compose service's environment, a Prisma datasource, an SQLite URL; not a
  commented line, nor a placeholder name, which a dump's database stands in
  for) and the tables SQL names; a table SQL creates or alters, Laravel's
  migrations create, or an ORM class maps (JPA, Entity Framework Core, Django
  with Wagtail's models, SQLAlchemy, TypeORM, Prisma, Doctrine), with its
  columns and the table each foreign key references, and many-to-many join
  tables;
  migrations count in order, so a table a later one drops is gone; a table
  in a schema is named by schema and name only where two schemas hold its
  name. An Access file's own tables are read by the
  MCP server only: the CLI notes each Access file a unit uses;
- statuses: the values an enum named for a status, a `CHECK … IN` list, an
  SQL `ENUM`, a table's flags (boolean columns, nullable dates of an event)
  or a field set to quoted values (`!Paid = "Y"`) give, and the lines that
  set each value;
- screens: each VB6 form and ActiveX document, with its caption, size, controls at their
  positions and the forms its code opens;
- entry points: HTTP routes in code (Express, NestJS, Spring, ASP.NET Core,
  Flask, FastAPI, Go), a VB6 form's caption, menu items and any control with
  a Click handler, VB6 Timers that do more than change the screen and `Handle…` procedures, scheduled jobs and
  message handlers; and each unit's test framework;
- the tests its reports name (Vitest, Jest or Playwright JSON, JUnit XML; by
  default its `reports/`), as `<file> › <title>` from its root; a Go test,
  which a report names by its package, in the file that declares it;
- its documents: READMEs, the documents of `docs/` and decisions folders and
  its ADR records, each with its title and headings.

Documentation from outside the code (folders, `.zip` files, public links) is
taken over MCP (`assay_start`'s `sources`, `assay_add_sources`).

They go to the repository's `.radical/assay/facts.json`. Then the units are
linked across the repositories: references, dependencies, `depends_on` and
connection strings as observed; OpenAPI paths, gRPC clients and addresses as
inferred. Each link cites the facts of both sides.

`packages/assay/bench` measures it on pinned public repositories of several
stacks and ages: `npx tsx packages/assay/bench/bench.ts` (and `--held-out`
for the ones no rule was tuned on).

## radical crucible

Sets Radical Crucible up in a repository, and says where it stands.

```sh
radical crucible init                       # settings, a fuzz file, .gitignore
radical crucible init --file spec/cart.fuzz.test.mjs
radical crucible init --explore             # + how a round builds and serves
radical crucible status                     # fuzz files, findings, last round
radical crucible status --json
```

`init` writes `.radical/crucible/crucible.json`, a fuzz file that passes as it
is (`tests/example.fuzz.test.ts`, or `.mjs` without a `tsconfig.json`), and
adds `.radical/crucible/rounds/` to `.gitignore`. It keeps any file that is
already there, and says so. It installs nothing: it prints the
`npm install --save-dev` line for what `package.json` does not list yet.

`--explore` also writes what an exploration round and `radical harden` need,
the `explore` and `runners` settings, found from the repository's files and
nothing else: the build script, a server (Vite's `preview` of a copy of its
`outDir`, `next start`, or the start script with `PORT` set), the brief
(`docs/EXPLORATORY-TESTING.md` or `README.md`), known-issue files, the model
folder, and a Playwright runner for its `testDir`. Settings without `explore`
get it added, their other keys kept. It lists what each setting was found
from, what it could not find, to fill in by hand, and what to check (no build
script, which is right for a product that needs no build; whether the start
script listens on `PORT`).

`status` lists the settings file, each fuzz file and whether it exists, the
findings by status with the open ones, and the last exploration round.

Exit status: 0 done, 2 no settings (`status`) or a bad argument.

An agent runs the same commands through the MCP server's `crucible_*` tools
([docs/CRUCIBLE.md](../../docs/CRUCIBLE.md#crucible-over-mcp)).

## radical fuzz

Runs a project's fuzz files (Radical Crucible): tests that do random sequences
of actions to a system and check its rules after every step. `.radical/crucible/crucible.json`
in the working directory lists them, and the folder findings go to:

```json
{
  "findings": ".radical/crucible/findings",
  "fuzz": [{ "file": "packages/ui/tests/invariants.test.ts", "cwd": "packages/ui" }]
}
```

Each file runs with `npx vitest run <file>` in its `cwd`, or with its own
`command` (a list). Paths are from the repository's root.

```sh
radical fuzz                    # plan ci: each file's fixed seeds and runs
radical fuzz night              # a random seed and 2000 runs of each world
radical fuzz --world bookstore --runs 300 --seed 7
radical fuzz night --survey     # record each new failure as a finding
radical fuzz --replay F-0003    # run a finding again
radical fuzz --report reports   # a Vitest JSON report per file, for radical check
```

`--survey` goes on after each failure and writes each one whose signature (its
rule, its last action and the shape of what differs, with the ids taken out) no
finding has yet as `.radical/crucible/findings/F-NNNN.md`, status `open`, with the
world, seed, path and length that replay it, the steps and what differs.
`--no-known` lets the fuzz files' known failures filter nothing, `--no-shrink`
reports the first failure as found.

A fuzz file is written with the engine,
[`@radicaltools/crucible`](https://www.npmjs.com/package/@radicaltools/crucible). It reports
a test case per world and one per world and rule (`on the bookstore model: undoRestores
holds`), which `radical verify` can bind to a scenario or a fitness function.
Each hardened or fixed finding of the file is a test case too, `<id> stays
fixed: <title>`, which replays its steps: the fuzz file finds the findings
folder through `.radical/crucible/crucible.json` by itself.

Exit status: 0 every file passed, 1 one failed, 2 radical fuzz could not run.

## radical harden

Turns a finding into a test bound to the model (Radical Crucible).

```sh
radical harden F-0003 --scenario "Undo is exact"
radical harden --gate F-0003
radical harden --gate --test "apps/e2e/tests/studio/views.spec.ts › a view keeps its places" --base main --runs 5
```

A fuzz finding is hardened by its own steps: the finding is marked `hardened`,
and its fuzz file replays the shrunk sequence as the test
`<fuzz file> › F-0003 stays fixed: <title>`, once and without the known
failures, so it fails until the bug is fixed. With `--scenario` it binds that
test to the scenario in `.radical/radical.json` (as `radical verify` does) and
keeps the scenario's name in the finding; it does not change the model's
files.

`--gate` checks a test before it is bound: with the source files changed since
the base (default: the merge base with `origin/main`) set back to it, the test
must fail; put back, it must pass; and it must pass `--runs` runs at once
(default 5). Tests, findings and `.radical/crucible/crucible.json` are not set back, and the
working tree is left as it was (files are copied aside, never stashed), also
when the gate is interrupted: Ctrl+C, `kill` or a closed terminal stops the
test, puts the changed files back and ends with exit status 2. A test
runs through the runner `.radical/crucible/crucible.json` gives for its folder, else with
`npx vitest run <file> -t <name>` in the file's package:

```json
{ "runners": [{ "files": "apps/e2e/", "cwd": "apps/e2e",
                "command": ["npx", "playwright", "test", "{file}", "-g", "{name}", "--reporter", "line"],
                "build": [["npm", "run", "build:web"], ["npm", "run", "build:hub"]],
                "repeat": ["npx", "playwright", "test", "{file}", "-g", "{name}",
                           "--repeat-each", "{runs}", "--workers", "{runs}", "--reporter", "line"] }] }
```

A runner's `build` (commands run from the repository's root) is made before
the run without the fix and before the run with it, so a test of a build (an
e2e test) runs on what the files are at each step; its `repeat` (with
`{runs}`) makes the runs at once one run of that command, for runs that
cannot go side by side (web servers on fixed ports). `--test` takes the
test's title with its describe blocks (`"<file> › <describe> › <name>"`);
Vitest and Playwright get the parts joined by spaces, as they match them.

A stage in which no test ran fails the gate, with a line that says so: the
name matches no test, or the test was skipped. The gate checks this for
runners that count their tests (Vitest, Playwright, Jest); for a runner of
your own it goes by the exit status.

Exit status: 0 done (the gate passed), 1 the gate failed, 2 radical harden
could not run or was interrupted.

## radical explore

An exploratory round (Radical Crucible): agents look for bugs no test
describes, each run in its own area. `radical explore` prepares the round and
checks what comes back; a coding agent's session starts the agents.

```sh
radical explore prepare --runs 5 --areas "layout under edits; milestones and undo"
radical explore verify 70 "f1-row.mjs 2" "f2-undo.mjs"
radical explore record .radical/crucible/rounds/round-70-74/run-70/REPORT.md
```

`prepare` builds the project once, copies what the runs need into
`.radical/crucible/rounds/round-<from>-<to>/build`, and gives each run a folder, its
ports (`<ports>+NN`, `+100+NN`, `+200+NN`) and a `PROMPT.md` with its area;
`BRIEF.md` names the commit, the commits and the model elements changed since
the last round (by area), the open findings, the setup, the rules and the
report's JSON form. `--since`, `--from` and `--no-build` change what it
counts from, the first run's number and whether it builds; a run number an
earlier round has is refused (exit 2). The brief asks
that scripts name no absolute path (they find the repository by walking up to
`.radical/crucible/crucible.json`), since a finding's script is copied out of the round.
`verify` serves a run's build on its ports (each server `serve` lists, on the
run's port it names: `app`, `hub` or `other`), runs its scripts from its
folder and stops the servers; a script not in the folder stops it before
anything runs (exit 2). A script shows the bug when it exits 1, and
says so in a line of its own (`REPRODUCED: yes` or `REPRODUCED: no`; `BUG: …`
and `FINDING: …` count as yes, whatever they say): `verify` prints those lines and whether the
bug shows for each script (the line wins, as a script that throws exits 1
too, and it says when exit and line disagree), keeps both in `round.json`, and
ends with the scripts that show the bug and those that do not. A run's folder
is `run-NN` in its round's folder, wherever the rounds folder is now. `record` writes a report's findings (`open`, or
`question`) with copies of their scripts and of the screenshot each names,
and warns about a copied script that names the repository's or the round's
absolute paths.

```json
{ "explore": {
    "rounds": ".radical/crucible/rounds", "brief": "docs/EXPLORATORY-TESTING.md",
    "known": ["docs/IMPROVEMENTS.md"], "model": ".radical/model",
    "build": [["npm", "run", "build:web"]],
    "copy": { "renderer": "apps/studio/out/renderer" },
    "serve": [
      { "cwd": "apps/studio", "command": ["npx", "vite", "preview", "--port", "{port}", "--strictPort", "--outDir", "{build}/renderer"] },
      { "cwd": "apps/hub", "command": ["npx", "vite", "preview", "--port", "{hubPort}", "--strictPort", "--outDir", "{build}/hub"], "port": "hub" } ],
    "ports": 4500, "rules": ["…"] } }
```

A project with no build can copy itself whole: `"build": [], "copy": { "app": "." }`.
The copy leaves out the rounds folder and every `.git` folder.

Exit status: 0 done, 2 radical explore could not run.

## Publishing (maintainers)

The public npm package is `@radicaltools/cli`. Its private `@radical/*`
workspace dependencies are bundled into the build. The package ships only
`dist/`, this README, its manifest and the MIT license.

From the repository root, install dependencies and validate the release:

```sh
npm ci --ignore-scripts
npm run typecheck -w @radicaltools/cli
npm run test -w @radicaltools/cli
npm run test:package -w @radicaltools/cli -- --out-dir ../../release
```

The package check builds and packs the CLI, installs the tarball offline into
a temporary project outside the monorepo, and runs the installed command to
verify its version, help and model checks. Only after validation does it copy
the verified tarball into `release/`. Temporary files are removed afterwards.

Log in with an npm account authorized to publish in the `radicaltools`
organization, then publish the verified first-release tarball:

```sh
npm login --auth-type=web
npm whoami
npm publish ./release/radicaltools-cli-0.2.0.tgz --access public
```

Complete npm's browser and 2FA prompts. When publishing directly from the
workspace, `prepublishOnly` runs the type check, unit tests and package check;
`prepack` builds fresh output and copies the root license. Publishing an
already verified tarball uploads that exact archive. The monorepo root and
the shared workspaces remain private.

The CLI shares one product version with the MCP server, the Desktop app and
the VS Code extension: set it for all of them with `npm run release` (see
*Releasing* in the root README), never in this workspace alone. `radical
--version` prints it, with the commit it was built from unless the build is the
release tagged `v<version>`.

Each package version can be published only once. After the first publish,
the npm organization's team settings can grant the `developers` team
read/write access to `@radicaltools/cli`.

### GitHub Actions with Trusted Publishing

The shared **Publish to npm** workflow (`.github/workflows/npm-publish.yml`)
publishes either CLI or MCP. After `@radicaltools/cli` exists on npm,
open its **Settings → Trusted publishing** and add GitHub Actions:

| Field | Value |
| --- | --- |
| Organization or user | `radicaltools` |
| Repository | `radical.tools` |
| Workflow filename | `npm-publish.yml` |
| Environment name | Leave empty |
| Allowed actions | Enable direct publishing with `npm publish` |

Configure this on each npm package that uses the workflow. If a trusted
publisher points at `cli-publish.yml` or `mcp-publish.yml`, replace it with
one using `npm-publish.yml` after merging this change. No npm token or GitHub
secret is needed. The workflow uses Node 24 and npm 11, with `id-token: write`
for its publish job.
Configure a new publisher when a release is ready: its first successful
publish must happen within two days; a dry run does not validate it.
See [npm's Trusted Publishing instructions](https://docs.npmjs.com/trusted-publishers/).

A release tag `v<version>` (see *Releasing* in the root README) starts the
workflow for the CLI and the MCP server together. It checks that the tagged
commit is on `main` and that the four released packages carry the tag's
version, type-checks and tests the monorepo, installs and checks the CLI
tarball outside the repository, uploads that archive as an artifact, and
publishes the same archive with provenance, on the dist-tag `next` for a
pre-release. A package version can only be published once; a version npm
already has is skipped, so a rerun publishes what is left.

To validate the archive without a release, use **Actions → Publish to npm →
Run workflow**, select `main`, choose **package: cli**, and leave **dry-run**
enabled. With **dry-run** disabled it publishes, but only from `main`.


## Sync node discussions with Confluence (experimental)

Publish a wiki as a managed page tree first (`export confluence --publish
--structure tree`). Run discussion sync from one designated machine or CI job.
Configure `CONFLUENCE_EMAIL` and `CONFLUENCE_API_TOKEN` in that runner's environment.
The account needs read access to the landing and node pages and permission to
create footer comments in the space. Tokens never belong in command arguments,
model files, sync journals, or source control.

```sh
radical discussions confluence connect ./model --view <wiki-id> --page <landing-url>
# Read the preview, including existing conversations, account and limitations.
# Repeat the same command with the returned confirmation token:
radical discussions confluence connect ./model --view <wiki-id> --page <landing-url> --apply --expect <token>
radical discussions confluence sync ./model
radical discussions confluence sync ./model --apply --expect <fresh-token>
radical discussions confluence status ./model
```

Preview writes neither local sync state nor remote comments. Apply reads again
and refuses if the preview token no longer matches. A preview token authorizes
only that snapshot and its exclusions. Add `--json` for structured output.
Use `--node <node-id>` (repeatable) on both preview and apply to limit a run to
selected nodes within the current wiki view. Other node pages are not read or
written. The filter applies to that invocation; use it again on subsequent runs.

Exit 0 means success, 1 means review/partial results or exclusions, and 2 means
an operational error. Review can be required even when some comments succeeded.

All supported existing footer comments on the currently selected node pages are
imported, including pre-connection comments. Existing local and remote threads
remain separate even when their text matches. To leave a conversation out,
repeat `--exclude local:<thread-uuid>` or `--exclude remote:<comment-id>` on the
preview and apply commands. Exclusions are stored and include descendants on
later runs; they are not automatically removed. Landing, inline, retained pages
outside the current view and unmanaged page comments are excluded. Missing or
replaced pages need review; sync never recreates or rebinds them.

The supported comment subset is paragraphs, bold, italic, inline code, line
breaks and absolute HTTP(S) links without credentials. Images, tables, macros,
mentions, attachments, raw HTML, lists and other unsupported content are held
with their source page for review; descendants are held too. The original remote
body is never modified or partially imported. This subset has automated tests
but **has not passed a live Confluence editor round trip yet**. Do not treat
these tests as evidence that editor normalization, republishing, permissions or
rate limits have been verified on a live site.

The connected account authors outbound posts. Local email addresses are never
exported or inferred as remote identity. Imported authors use Confluence account
IDs; display names are shown if present in provenance. The first import upgrades
discussions.json losslessly to version 2, preserving local UUIDs, email, nesting,
resolution and timestamps. **Older Studio versions cannot read version 2.**
Update all writers first and back up the folder before importing. Local-only
files keep their existing format. Studio displays source links, imported account
identity and resolved-thread review warnings; sync itself runs through the CLI.

Edits, deletions and resolution are not synchronized. Linked local/remote edits
and remote disappearance are reported for manual review without overwriting.
A remote reply to a resolved local thread is imported and flagged; the thread
stays resolved. After reviewing it, reopen the thread in Studio to acknowledge the imported
reply. Until then the preview continues to report it for review.

### Interrupted runs and runner handoff

Keep these files together as durable collaboration state:

- `discussions.json`: human content and imported provenance;
- `discussions-confluence-sync.json`: checksummed, versioned mappings, pending
  imports, exact staged outbound payloads, exclusions and last result;
- `discussions-confluence-connection.json`: connection receipt detecting a missing
  or mismatched journal.

Choose whether to commit all three. Never merge competing journals in Git or
start another clone while the designated runner is running. Stop the old runner
before transferring these files together. Local process locks do not coordinate
different computers. Do not discard a missing/corrupt/conflicted journal and
reconnect: restore a consistent backup and review the corresponding remote
comments. A crash creating the first connection receipt before its journal also
stops safely for manual review, before any comments are posted or imported.

Imports stage a stable local ID before acquiring the ordinary short discussion
writer lock. Recovery verifies or finishes the same import, preserving concurrent
Studio posts. Network calls never hold that writer lock. Outbound posts are staged
as uncertain before the request. No create is automatically retried, even for a
429. If its acknowledgement is lost, sync pauses the entire affected page:
inspect Confluence and the intended payload in the journal, then preview and
apply one of these recovery commands:

```sh
radical discussions confluence sync ./model --bind <local-comment-uuid>=<verified-remote-id>
# Repeat with --apply --expect <token> after inspecting the remote page/parent.
# Only if you checked and decided to post again:
radical discussions confluence sync ./model --retry <local-comment-uuid>
```

Binding verifies page, parent and uniqueness, retaining the original local UUID.
An explicit retry can duplicate a comment if the first request actually succeeded;
never retry merely because the CLI timed out. Recovery returns review status and
requires a fresh sync preview afterward. Other pages can continue when one page
is held. Stale `.discussions-confluence-sync.lock` files may be removed only after
verifying their recorded process has stopped; locks are never automatically stolen.
External editors and Git do not honor locks: observed changes stop the runner,
but ordinary filesystems cannot prevent every change in the final rename window.

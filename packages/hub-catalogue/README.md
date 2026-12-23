# @radical/hub-catalogue

The Architecture Hub's catalogue of concern packs and the tooling around it.

- `packs/<group>/<id>.ts`: one best practice, written as a spec (the default
  export, type `PackSpec` in `src/packSpec.ts`): when it is on, what we do,
  why, what it costs, at most two questions, and at most three rules, each
  with how it is measured.
- `profile.ts`: the project profile, five questions that are the same for
  every pack: how large the project is, who uses it, what it keeps about
  people, whether anyone outside calls its API, how soon it must be back.
  A pack's `on` is its rule on them (`'always'`, or conditions on the
  answers); `proposes` starts its own questions at another answer for some
  projects. The build copies both into the pack's `hub.concern.scope`.
- `triggers.ts`: the queries that find the elements a pack is about.
- `catalogue/concern/<id>.radical`: the Radical Studio document each spec
  builds, with a `hub` metadata block (format in `@radical/common/hubFormat`).
  `npm run build:packs -w @radical/hub-catalogue` builds every spec (or the
  files given as arguments) and refuses a pack below the standard, naming
  what it lacks; `--check` fails when a file is not what its spec builds.
- `@radical/hub-catalogue`: `readCatalogue`, `validateCatalogue`, `buildIndex`,
  `CATALOGUE_DIR`.
- `@radical/hub-catalogue/vite`: `hubCataloguePlugin()`. It serves the catalogue
  under `/hub/v2/` (`HUB_DIR` in `@radical/common/hubFormat`) in dev and emits it
  at build time. The number goes up when an installed desktop app would misread
  the new packs; what the earlier addresses hold stays as it was (ADR *The Hub's
  catalogue has its version in its address*).

## The standard

A pack is read in a minute. Kept by the build and `tests/concernPacks.test.ts`,
as ADR *The Hub holds best practices, switched on by a project profile* decides:

- `concernPackProblems` (`@radical/common/concerns`): a group, a rule on the
  profile and a source with a link; one ADR marked with the concern and one to
  three fitness functions that implement it, for any answers; no need,
  requirement or scenario; at most two questions (and seven empty places to
  write in, which count apart), each option saying what it
  means and changing something; every `{{KEY}}` a question, every question
  used; and the lengths of `PACK_LIMITS` (a label, the decision, a rule, how it
  is measured). The limits are ceilings: they never go up to let a pack grow.
- `specProblems` (`src/packSpec.ts`): a rule's characteristic, trigger and
  period exist. A rule names a sensor only when a built-in one measures it
  (`PACK_SENSORS`: `github-actions`, `lighthouse`), whose metric
  names are the same in every project. Every other rule that counts something
  brings its condition, and the project the sensor; the rest a test or a review.
- `boundImportProblems` (`src/packCheck.ts`): imported with every combination
  of answers and bound in a shop model, the pack passes `radical check` apart
  from the measuring that is left to the project.
- `tests/profile.test.ts`: every pack carries the profile and a rule, four
  example projects get the packs they need, and what a small shop gets stays
  under its ceiling.

A question has a default, or `blank`: an empty place for the project's own
answer, which the Hub does not propose (Technology stack). `blank` is what the
texts read until it is given, `hint` says what belongs there, and the decision
is proposed until then, unless the place is `optional`.

A rule is checked in one way, which its spec says: `metrics`, the condition of
a rule that counts something, whose metric name means the same in every pack; `sensor`, the same with a
built-in sensor that measures it; `manual`, a person's review; or `tested`, for
behaviour, which the team's test checks. The repository brings what measures a
metric (ADR *Packs name the metric, repositories measure it*); where common
tools write SARIF, the rule's `measured` gives the `radical sense sarif <file>
--metric <name>=…` command that needs no script.

- `confirmed: '90d'` beside a number that says less than the rule: a person's
  review joins the condition, and the rule passes only with both.
- A limit that old violations may exceed asks for today's number
  (`x.count <= {{COUNT}}`, default 0), never `<= baseline`: a baseline is the
  median of earlier runs somebody has to keep, and is not judged without them.
- A number a pack asks for must be in one of its rules; the build refuses it
  otherwise.

A pack's `words` are what people search for when they mean it (login, GDPR,
rollback): the Hub's and Studio's searches read them, and nothing shows them.

An older model keeps its decisions: `formerly` lists the concern ids of the
packs one took the place of, and an ADR marked with one of them still counts.

Only apps/hub (hub.radical.tools) ships the catalogue. Studio, the MCP server and
the CLI read the project's Hub over the network (`@radical/common/hubReader`, ADR
*One Hub address, read live*).

- `./folder` checks a folder of packs and writes its list, for `radical hub build`.
- `./serve` serves this catalogue, or such a folder, on this computer. Vitest's
  global setup `./testHub` names it in `RADICAL_HUB`, and `node tools/with-hub.mjs
  <command>` runs any command with it. A script Node runs as it is imports
  `./serve.mjs`.

`./vite` is a small CommonJS file that loads `src/vite.ts` through tsx, so
Vite and electron-vite configs can import it like any other plugin:

```ts
import { hubCataloguePlugin } from '@radical/hub-catalogue/vite'

export default defineConfig({ plugins: [react(), hubCataloguePlugin()] })
```

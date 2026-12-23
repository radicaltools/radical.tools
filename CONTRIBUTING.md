# Contributing to radical.tools

Thank you for your interest in contributing! This document explains how to get involved.

## Ways to contribute

- **Report bugs** — open a [bug report](https://github.com/radicaltools/radical.tools/issues/new?template=bug_report.md)
- **Request features** — open a [feature request](https://github.com/radicaltools/radical.tools/issues/new?template=feature_request.md)
- **Submit code** — fork the repo and open a pull request
- **Improve documentation** — fix typos, clarify explanations, add examples
- **Share a concern pack** — add one to the [Hub](https://hub.radical.tools) as a spec under `packages/hub-catalogue/packs/<group>/` (see `packs/security/authentication.ts`): one best practice, as one decision and at most three rules, and build it with `npm run build:packs -w @radical/hub-catalogue`, which tells you what it still lacks of the standard

## Development setup

**Prerequisites:** Node.js ≥ 20, npm ≥ 9

```bash
git clone https://github.com/radicaltools/radical.tools.git
cd radical.tools
npm install
npm run dev        # Electron app with hot-reload
npm test           # Run tests
npm run e2e        # End-to-end suite (Playwright), see apps/e2e/README.md
npm run typecheck  # Type-check
npm run lint       # ESLint
npm run codeql     # CodeQL security and quality analysis (the first run downloads about 660 MB)
```

## Project structure

npm workspaces monorepo; run commands from the repo root.

```
apps/
  studio/         — Radical Studio (Electron app + web SPA)
    src/main/       — Electron main process
    src/preload/    — Electron preload bridge
    src/renderer/src/
      ai/           — AI chat, providers and Forge
      components/   — Studio's own UI (toolbar, extra views, modals)
      persistence/  — Autosave between the diagram store and documents
      store/        — documentStore
    tests/          — Vitest unit tests
  vscode/         — VS Code extension
  hub/            — Architecture Hub read-only viewer
  e2e/            — End-to-end regression suite (Playwright)
  mcp/            — @radicaltools/mcp: local stdio MCP server for model folders
  cli/            — @radicaltools/cli: radical check, which checks a model folder
  web/            — Marketing site and manual (radical.tools)
  bench/          — The Radical benchmark: with and without Radical, scored by hidden tests (private; CI does not run it; results stay off git), see apps/bench/README.md
packages/
  common/         — @radical/common: model types, metamodels, formats, AI tools (no UI deps)
  layout/         — @radical/layout: Smart Layout and headless layout engines
  ui/             — @radical/ui: canvas, panels, views and the diagram store (Studio + Hub)
  host-bridge/    — @radical/host-bridge: Studio ↔ host contract (Electron, VS Code, browser)
  hub-catalogue/  — @radical/hub-catalogue: the Hub's concern packs (specs, built .radical files), their standard, Vite plugin
  node-files/     — @radical/node-files: model folders on disk for Node (MCP, CLI)
.radical/        — the architecture model (.radical/model/), sensors and Crucible of radical.tools itself, checked in CI
```

## Workspace boundaries

`npm run check:workspaces` (run in CI) enforces these rules:

- Packages (`packages/*`) depend only on other packages. Apps (`apps/*`) depend
  on packages, never on each other. The exceptions are listed with a reason in
  `tools/check-workspaces.mjs`.
- Reach another workspace through its package name and the entry points in
  its `exports`, never through a relative path.
- Declare every package you import in your workspace's `package.json`.
- Every workspace with `src/` has a `typecheck` script, and every workspace
  with tests has a `test` script.

## Daily workflow (for maintainers)

The `main` branch is protected — direct pushes are rejected. All changes go through a PR.
CI (`Type-check & Test`, `E2E`, `Static analysis` and `Architecture model`) must pass before merging. The last runs `radical check` on `.radical/model/` with the test reports and the measurements: a change that alters behaviour updates the model (requirements, scenarios and the tests they name). Run `npm run test:reports`, `npm run e2e`, `npm run lint`, `npm run codeql`, `npm run sense:static-analysis`, `npm run sense:pull-request` and `npm run check:architecture -- --metrics reports/metrics` locally first. A change to the UI also updates the manual (`apps/web/manual.html`) and its screenshots (`npm run docs:screenshots`).

Recommended git aliases (set up once globally):

```bash
git config --global alias.feature '!f() { git checkout main && git pull && git checkout -b "feature/$1"; }; f'
git config --global alias.hotfix  '!f() { git checkout main && git pull && git checkout -b "hotfix/$1"; }; f'
git config --global alias.done    '!git push -u origin HEAD && gh pr create --fill --web'
```

Then the daily loop is:

```bash
git feature my-feature-name   # pulls latest main, creates feature/my-feature-name
# ...make changes...
git add . && git commit -m "feat: describe change"
git done                       # pushes branch and opens PR in the browser
```

Branch naming: `feature/<name>`, `hotfix/<name>`, `docs/<name>`.

### Static analysis

No finding stays open (see the ADR *Static analysis on every pull request* in `.radical/model/`):

- **CodeQL** reads what is shipped and the workflows. Fix a finding; a false alarm is accepted on the line above it, with the reason: `// codeql[js/polynomial-redos] Every character starts a match, which is taken.`
- **ESLint** reads all the code. The findings from before the rules came are recorded in `eslint-suppressions.json`; a file may not gain one. When you fix a recorded one, lower the record with `npm run lint -- --prune-suppressions`. A rule disabled in the code needs its reason after `--`.
- **npm audit** (ADR *Known vulnerabilities held back by npm audit*): no critical or high vulnerability in the production dependencies. Update the package (`npm audit fix`); one that cannot be updated yet goes into `.radical/sensors/npm-accepted.json` with a reason and a date.

## Pull request process

1. **Create a branch** from `main` (use `git feature` / `git hotfix` above).
2. **Write or update tests** for changed behaviour (run `npm test`).
3. **Type-check and lint** — `npm run typecheck` and `npm run lint` must pass with no errors.
4. **Keep PRs focused** — one feature or fix per PR.
5. **Add a changelog entry** under `## [Unreleased]` in `CHANGELOG.md` for a change users can see; a release moves those entries under its version (see *Releasing* in the README).
6. **Describe what and why** in the PR description.
7. A maintainer will review and merge or request changes.

## Coding conventions

- TypeScript strict mode; no `any` unless unavoidable
- React functional components with hooks
- State via Zustand + Immer: the diagram store in `packages/ui/src/store/`, documents in `apps/studio/src/renderer/src/store/`
- Tests live in `tests/` and use Vitest

## Commit style

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add treemap export to PNG
fix: correct ELK layout for nested containers
docs: clarify metamodel editor usage
test: add sequence view collapse test
```

## License

By contributing you agree that your contributions will be licensed under the [MIT License](LICENSE).

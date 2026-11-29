# Radical benchmark

Does radical.tools help when an AI agent builds and then changes a system, and
at what cost? The same agent builds a shop back end in step 0 and changes it
over 31 more steps, in three arms: A bare, B with Markdown docs, C with Radical
(the MCP server and `radical check`). A product owner simulated by a model
answers the agent's questions; hidden tests score every step through an adapter
a model writes. `DESIGN.md` has the method, `systems/shop/` the system (brief,
steps, hidden details and tests), `arms/` what each arm is told.

A private workspace: never published, and CI does not run it (a run takes hours
and costs money).

## Run

```sh
cd apps/bench
# one arm, steps 0–15, with this checkout's CLI and MCP server (build them first)
caffeinate -is node harness/run.mjs --arm c --model sonnet --seed 1 --version pilot13 --steps 0-15 --radical-local ../..
node harness/report.mjs --version pilot13
```

Run it under `caffeinate` (macOS): a laptop that sleeps freezes the sessions,
and the harness's step timeout counts the time asleep.

Options of `harness/run.mjs`: `--context`, `--po-memory`, `--standards 1`
(`--standards-ref`), `--ballast`, `--radical-local <checkout>`; see its header.
Work folders go to `BENCH_WORK` (default `../bench-work` beside the checkout);
the group standards model is read from `BENCH_STANDARDS` (default
`../radical.bench.standards`). Each session runs Claude Code headless (`claude
-p`), so `claude` must be installed and signed in.

## Results stay off git

`runs/` (transcripts, the product owner's answers, scores) and `results/`
(reports) are ignored by git (ADR Benchmark in the monorepo, runs off git).

## Live Forge tests

`forge-live/` runs Radical Forge with a real model on the test briefs in
`forge-live/briefs/` (ADR Live Forge tests by hand, recordings in every PR):

```sh
npm run build:web && npm run build:hub
npm run build -w @radicaltools/cli && npm run build -w @radicaltools/mcp
ANTHROPIC_API_KEY=… npm run forge:live -w @radical/bench -- [--model haiku|sonnet|opus] [--briefs id,id] [--only studio|agent] [--record]
```

Each brief runs twice. **Studio** runs it in a browser (Playwright,
`apps/e2e/live`) through the API, with the key in its AI settings as its
users have it; it skips the questions and accepts every proposal. **The agent**
is Claude Code headless (`claude -p`) with this checkout's MCP server on a new
model folder, a product owner simulated by a model answering its questions;
it runs on the Claude Code login of whoever runs the tests (a subscription),
and the harness keeps the API key from it (the report says how it signed in).
Each run is held to: the model passes its check with the implementation left
out, no stage stopped at its round limit and no tool call failed, the brief's
expectations are in the model, Studio's and the agent's models agree within
the brief's ratio, and a judging model (on the API) scores it at least the
brief's threshold. The report and the models go to `runs/forge-live/<time>/`;
the command exits 1 when a brief fails.

`--record` keeps what the model answered in Studio's run in
`apps/e2e/fixtures/forge-recordings/<brief>.json`, made with element ids from
a fixed sequence; `apps/e2e/tests/studio/forge-replay.spec.ts` replays it in
every pull request, with no network and no key, and fails when Studio asks
what the recording does not hold: record it again.

In CI the `Forge live` workflow runs it only when started by hand, with the
secrets `ANTHROPIC_API_KEY_FORGE_LIVE` (Studio and the judge, a key with a
spend limit set in the Anthropic Console) and `CLAUDE_CODE_OAUTH_TOKEN` (the
agent, made by `claude setup-token`).

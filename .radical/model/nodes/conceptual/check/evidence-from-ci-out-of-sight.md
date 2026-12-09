---
id: "2a496bde-c1cf-4a4a-b21f-c284328d0946"
type: "need"
label: "Evidence from CI out of sight"
kind: "stakeholder-note"
source: "isostride, a team using radical CLI 0.5.0 with the git hooks; questions answered by the product owner, 2026-11-27"
---

A team using radical CLI 0.5.0 with the git hooks from radical hooks install (isostride) needs to see where the test results and measurements in Studio come from and why they are old. For a long time Studio showed stale test results, and nothing said why. There were two causes; the fix lay in the team's setup, but the tool made both hard to see:

1. **--from-ci finds nothing, and nobody is told.** The hooks run `radical check <model> --from-ci --quiet --detach >/dev/null 2>&1 || true`. The team's CI never uploaded test reports as GitHub artifacts: they went to S3, and the verdict step read them from there. Run by hand, the command says the artifacts of the runs hold no test report; through the hooks that message never shows, and Studio keeps showing whatever was saved last, with no hint of where it came from or how old it is.
2. **check --report always writes .state/test-results.json.** A test of the team's merge gate runs `radical check <model> --report <a deliberately broken report> --format json` and expects a failure. As check saves every report it reads, each local test run left "1 failed" in Studio, and that local report also wins over CI's results for the same and older commits, so working artifacts would not have fixed it either. The team's workaround is to run that test on a copy of the model in a temporary directory.

Metrics measured in CI (radical-metrics/1 files written by radical sense --out) do not reach Studio either: they show only when measured locally. The same holds for what is measured at night.

What is needed:

- Studio shows where the test results come from (a local --report or a CI run, with its id), with the commit and the time.
- A fetch from CI that finds nothing or fails is visible: every --from-ci attempt, --quiet included, writes .state/ci-fetch.json (time, HEAD, outcome, CI's message). The Inspector's Tests chip marks a failed last fetch and gives the message and what to do (e.g. "CI does not upload test reports as artifacts"). radical setup --status prints the last fetch too. Plus "· local" on the chip for --report results.
- The docs for --from-ci and hooks install say plainly that CI has to upload the reports as artifacts, with an example GitHub Actions step and the "ci": { "artifacts": [...] } setting in radical.json.
- A way to use check as a gate without changing what Studio shows: a --no-keep flag. With it check reads --report and --metrics and judges, but writes nothing beside the model (neither test-results.json nor measurements.json). --evidence, --ratchet and --adopt still write, as they are explicit writes. The default behaviour stays as it is.
- Metrics measured in CI reach Studio without being measured again locally: --from-ci reads the metrics too, from the same artifacts (ci.artifacts in radical.json): radical-metrics/1 files go to .state/measurements.json, merged by the time of measurement (the latest wins, as today). The hooks get them for free. The Measurements chip says which come from CI (run, commit).
- The measurements of the last night's run in CI are fetched by radical check --from-ci too, even though the Inspector is then red until the limits they exceed are kept; otherwise Studio shows metrics not measured that CI did measure.

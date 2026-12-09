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
- A warning, in Studio or in a status command, when the last --from-ci fetch found no reports.
- The docs for --from-ci and hooks install say plainly that CI has to upload the reports as artifacts, with an example GitHub Actions step and the "ci": { "artifacts": [...] } setting in radical.json.
- A way to use check as a gate without changing what Studio shows, such as a read-only flag (--no-keep), or no saving of reports when --format json is used.
- Metrics measured in CI, by day or at night, reach Studio without being measured again locally.

Q: How should a --from-ci fetch that finds nothing or fails (the hooks run it with --quiet, output to /dev/null) be made visible? Other options offered: record and chip only, without a line in radical setup --status; a hooks log in .state/hooks.log instead of /dev/null, nothing in Studio.
A: Record + chip + status (Recommended): every --from-ci attempt, --quiet included, writes .state/ci-fetch.json (time, HEAD, outcome, CI's message). The Inspector's Tests chip marks a failed last fetch and gives the message and what to do (e.g. "CI does not upload test reports as artifacts"). radical setup --status prints the last fetch too. Plus "· local" on the chip for --report results.

Q: How should check be usable as a gate without writing .state/test-results.json and .state/measurements.json beside the model? Other options offered: no write with --format json, as isostride proposed; both.
A: A --no-keep flag (Recommended): an explicit flag: check reads --report and --metrics and judges, but writes nothing beside the model (neither test-results.json nor measurements.json). --evidence, --ratchet and --adopt still write, as they are explicit writes. The default behaviour stays as it is.

Q: How should metrics measured in CI (radical-metrics/1 files from radical sense --out) reach Studio, as --from-ci reads only test reports from the artifacts? Other options offered: a separate command such as radical sense fetch --from-ci; not now, with isostride downloading them and passing them with --metrics.
A: --from-ci reads the metrics too (Recommended): the same artifacts (ci.artifacts in radical.json): radical-metrics/1 files go to .state/measurements.json, merged by the time of measurement (the latest wins, as today). The hooks get them for free. The Measurements chip says which come from CI (run, commit).

Q: (No question: the product owner's remark, 2026-12-03.)
A: "I still see 21 metrics not measured"

Q: Shall radical check --from-ci also fetch the last night's measurements, though the Inspector is then red until the limits they exceed are kept?
A: Yes. (no requirement)

---
id: "88679abf-e9c2-4735-aeaf-81889cfc7e4e"
type: "requirement"
label: "Nightly measurements become findings"
action: "the nightly workflow shall write a finding for it in .radical/crucible/findings/ (source sense, open), naming the condition, what was measured, the commit and the run, unless an open finding on main already says the same, and keep the night's findings in one standing bot pull request: one proposed there already keeps its number, the day it was found and what a person wrote into it, and says on how many nights it was seen; one whose condition holds again is taken out; one a night could not judge stays; a comment says what came and what went; and with none left the pull request is closed. A value beyond its margin against the baseline shall become a finding only when the night before was beyond its own margin too."
ears_type: "event-driven"
rationale: "The agreed SDLC: the pull-request gate stays deterministic, the sensors that vary run at night, and what the night finds goes to .radical/crucible/findings through a bot pull request, not into the model or Studio (ADR Studio's speed is measured nightly). Evidence: tools/nightly-findings.ts, .github/workflows/nightly.yml, packages/crucible/src/findings.ts Until 2026-12-19 every night opened a pull request of its own and knew only main's findings: 42 of them since 2026-10-30, of which two were merged, each saying the night before's findings again under the same numbers. Evidence: tools/nightly-findings.ts (nightlyFindings, proposal)."
trigger: "the nightly run's measurements break a metric condition of a fitness function triggered on nightly, or measure nothing for one"
---

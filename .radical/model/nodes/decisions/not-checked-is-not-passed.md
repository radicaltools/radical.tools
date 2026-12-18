---
id: "90b77abc-b145-4e7c-8d38-cb65887a7192"
type: "adr"
label: "Not checked is not passed"
alternatives: |
  1. Only a clearer text, status 0 kept: a pipeline reads the status, not the text, so a gate without its reports would still pass.
  2. Run test-not-run and metric-not-measured with no reports: one finding for each test and condition, a wall of errors with one cause, and a count that --ratchet and --adopt would take for a baseline.
  3. Always an error: breaks the CI of every model on the lenient defaults at an upgrade.
  4. Status 2 (could not run): it says the setup is broken, and a project could not choose a warning.
consequences: |
  - Green means checked, in the terminal, in CI and in Studio.
  - A pipeline with goals or a strict gate that calls radical check without its reports fails after an upgrade: it gives the reports, or says --model-only.
  - Models on the defaults get a warning and keep status 0.
  - A check on a developer's machine judges with results that may be old; it names when they were read, and a test they lack stays a warning.
context: "The rules that read test reports or measurements did not run without them, and a rule that does not run finds nothing: radical check on a fresh clone of a model with the strict gate ended in \"0 errors\" and status 0, with every requirement unverified, and the Inspector said \"Nothing to fix. The check passes\". A CI job that lost its --report option passed for good. One test file missing from the reports was an error in the strict gate, and no report at all was not. With one kind of evidence read, the goals that wait for the other were counted as 0% and failed, so a first radical sense turned a green model red."
date: "2026-12-18"
decision: "A check that had nothing to read for what the model names says so in a finding of its own, checks-not-run, one for tests and one for measurements. It is as severe as the project's own rules for a check that did not run (test-not-run, metric-not-measured) and an error when a goal of check.json waits for those results; otherwise a warning. A goal fails only on what was read: one that the missing results could still reach is not run, not unmet. Neither radical check nor the Inspector shows its sign of success while something named was not checked. radical check --model-only checks the model alone and says that it did. Without --report or --from-ci, radical check reads the test results kept beside the model, as it reads the measurements kept there and as the Inspector does. Recorded reviews are no measurements of sensors: with reviews alone, the conditions they match are judged and every other one still waits in the one finding."
status: "accepted"
---

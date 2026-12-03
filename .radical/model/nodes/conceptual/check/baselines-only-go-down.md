---
id: "01635a8a-9c61-4e42-b1c9-5a3882914c15"
type: "requirement"
label: "Baselines only go down"
action: "lower each rule's baseline (max) in the config to the count found now, never raise it, and leave the baseline of a rule that did not run (the test rules and the goals on what tests verify without a test report, every model rule, stale-reference included, on a folder that is no model, and in Studio's Inspector the rules on the folder's files, which Studio does not read), which the output and the Inspector's Settings mark not run; in a repository that judges only its part of a model kept elsewhere (model in its .radical/radical.json) it shall lower no baseline of the model's check.json and exit with 2, unless --config names a config of the repository's own, whose baselines it lowers; with --alone or --trigger, which leave part of the model out, it shall lower no baseline and exit with 2"
ears_type: "event-driven"
rationale: "An existing model adopts the gate without fixing every gap first, and each pull request can only shrink the debt. Counted on one repository's part, the model's baselines were lowered for every other repository that judges its own part (F-0114, round 201–210). Evidence: ratchetConfig in packages/common/src/check/index.ts; apps/cli/src/check.ts. A check run with --alone or --trigger lowered the baselines to what it counted on the part it checked (F-0145, round 211–220). The exit with 2 is the model's decision."
trigger: "`radical check` runs with --ratchet"
---

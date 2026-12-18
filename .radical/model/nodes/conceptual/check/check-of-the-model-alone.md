---
id: "7d2853dd-7d2c-406d-bcb5-bcc06401ff3e"
type: "requirement"
label: "Check of the model alone"
action: "check the model without test results, measurements and the goals that read them, report no checks-not-run, say in the last line that only the model was checked, and refuse the option as wrong usage together with --report, --from-ci, --metrics, --baseline, --evidence or --trace"
ears_type: "event-driven"
rationale: "A repository that holds only the model, or a hook before a commit, has no results to give. Evidence: apps/cli/src/check.ts"
trigger: "radical check runs with --model-only"
---

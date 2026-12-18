---
id: "cc8f95cd-f163-4711-aba0-91af314ef5db"
type: "requirement"
label: "Check reads the results kept"
action: "check with them as the Inspector does, and say on standard error when they were read"
ears_type: "event-driven"
rationale: "The measurements kept there were read already; without the tests, radical check said not checked right after a check that had read them. Evidence: apps/cli/src/check.ts"
trigger: "radical check runs without --report, --from-ci, --model-only, --adopt and --ratchet, and test results are kept beside the model"
---

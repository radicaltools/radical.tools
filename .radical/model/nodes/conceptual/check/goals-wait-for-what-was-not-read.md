---
id: "37f449c2-eaac-4f4e-a5dd-dba2c9b5efcb"
type: "requirement"
label: "Goals wait for what was not read"
action: "report a goal as unmet only when it would be unmet with every check that waits for the missing kind passed, and otherwise list the goal as not run"
ears_type: "event-driven"
rationale: "After radical sense alone the requirements verified read 0% and failed, though no test had been asked. Evidence: packages/common/src/check/goals.ts"
trigger: "the check reads test results but no measurements, or measurements but no test results"
---

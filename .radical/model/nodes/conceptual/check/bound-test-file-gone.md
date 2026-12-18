---
id: "65e466e7-2619-40b3-bf8b-f8f7a0eec687"
type: "requirement"
label: "Bound test file gone"
action: "report test-file-missing, an error by default, for each scenario or fitness function with a bound test whose file no path of the repository is or ends with, leaving out ids that name no file (a class name of a JUnit report)"
ears_type: "event-driven"
rationale: "Evidence: apps/cli/src/check.ts (missingTestFiles)"
trigger: "radical check runs in a repository whose .radical/radical.json or suite specs bind tests"
---

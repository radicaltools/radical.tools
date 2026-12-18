---
id: "84bac76a-65fb-44d7-a5db-4085a02ccb32"
type: "fitness-fn"
label: "Checks not run tests"
cadence: "triggered"
characteristic: "functional-suitability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

packages/common/tests/checkNotRun.test.ts checks that a model whose named checks had no results to read never passes without a finding: the severity by check.json, the goals that wait, one kind of evidence beside the other, and the check of the model alone.

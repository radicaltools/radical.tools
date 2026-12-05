---
id: "509fac80-819f-4b3d-965d-d612801a23f4"
type: "fitness-fn"
label: "Fuzz suites follow their spec"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

Every run of a suite that has a spec compares the actions and rules the spec declares with those its implementation gives, and fails on a difference; the engine's tests check that comparison, and the repository's own invariants suite runs from .radical/crucible/suites/invariants.json in CI.

Threshold: every suite's spec and implementation name the same actions and rules

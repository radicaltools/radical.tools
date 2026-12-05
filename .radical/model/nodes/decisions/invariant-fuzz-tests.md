---
id: "e41c4ac6-8b6e-44d3-93e1-dc97f18b4272"
type: "fitness-fn"
label: "Invariant fuzz tests"
cadence: "triggered"
characteristic: "reliability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

packages/ui/tests/invariants.test.ts, the implementation of the suite spec .radical/crucible/suites/invariants.json (Radical Crucible's engine, @radical/crucible): random sequences of the spec's 30 store actions, by their weights, on its three worlds (the bookstore, the nested and the sample model), with the spec's 11 rules checked after every step (undo/redo exact, save round trip, reload changes nothing, containment and no sibling overlap, no dangling references, milestone edits leave the live model alone, …). It reports a case per world and one per world and rule; each rule's cases verify the scenario the spec names for it. radical fuzz runs it by plan.

Threshold: Every invariant holds for the fixed seeds in CI

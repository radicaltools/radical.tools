---
id: "4e672217-5365-409b-a84f-a01bd7ef29a7"
type: "fitness-fn"
label: "Crucible place tests"
cadence: "triggered"
characteristic: "functional-suitability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

apps/e2e/tests/studio/crucible-place.spec.ts: the findings of a repository opened as a folder show in a place of the rail, read and written in the format of @radical/crucible, Studio setting only open, question and intended, and never over a file changed since it was read.

Threshold: the suite passes in CI.

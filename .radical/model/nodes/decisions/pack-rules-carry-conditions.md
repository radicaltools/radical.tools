---
id: "f7166847-4c76-446a-90aa-375d90964545"
type: "fitness-fn"
label: "Pack rules carry conditions"
cadence: "triggered"
characteristic: "compatibility"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

packages/hub-catalogue/tests/concernPacks.test.ts reads every rule of the catalogue: each condition can be read, a metric has one meaning over all packs, a rule kept by a person asks for its review, and a rule that brings no condition says in its spec that a test checks it. scripts/build-packs.ts refuses a rule checked in no way or in two.

Threshold: 0 rules without exactly one way of being checked

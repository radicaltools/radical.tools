---
id: "2550fd28-8973-4b8d-9f9e-1716df4a92cc"
type: "fitness-fn"
label: "Sensor output tests"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

apps/cli/src/senseOutput.test.ts runs sensors that print a marker on both of their outputs, through radical sense run and by hand, and checks that the marker reaches neither output of the CLI nor a file it was not asked to write, and that a dry run starts nothing.

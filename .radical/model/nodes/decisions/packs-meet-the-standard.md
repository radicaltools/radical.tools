---
id: "45518545-1bd8-482e-9afd-92a36a6cf25d"
type: "fitness-fn"
label: "Packs meet the standard"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

packages/hub-catalogue/tests/concernPacks.test.ts validates every pack of the catalogue with concernPackProblems (@radical/common/concerns): its group, profile rule, source and options, every {{KEY}} against its questions, and the upper limits: two questions, seven empty places, one decision, three rules for any answers, no need, requirement or scenario, and the length of the decision and of each rule. scripts/build-packs.ts runs the same before it writes a pack's file.

Threshold: 0 packs with a problem; every group holds at least one pack

---
id: "723221b1-0453-4bd7-b368-956decaefc73"
type: "fitness-fn"
label: "No open code quality finding"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
measure: "codeql"
metrics: "sarif.quality{tool=CodeQL} == 0"
scope: "holistic"
trigger: "pull-request"
---

The findings of the same CodeQL analysis whose rules have no security severity: unused variables, conditions that never change, assignments nothing reads.

Threshold: none open.

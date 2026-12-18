---
id: "3d71be6d-395e-4a25-ae3e-0de806095571"
type: "fitness-fn"
label: "No open security finding"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
measure: "codeql"
metrics: |
  sarif.security{tool=CodeQL} == 0
  sarif.suppressed.unjustified{tool=CodeQL} == 0
  sarif.rules{tool=CodeQL} >= 100
scope: "holistic"
trigger: "pull-request"
---

CodeQL analyses the shipped code and the workflows (npm run codeql, tools/ci/codeql.mjs), and the sensor codeql reads its SARIF. It counts the open findings of rules with a security severity, the findings accepted in the code without a reason, and the rules that ran, so that an analysis without rules does not pass.

Threshold: no open security finding, none accepted without a reason, for each language.

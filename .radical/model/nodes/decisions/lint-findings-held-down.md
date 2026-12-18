---
id: "4561b5ba-0393-408d-ba5c-db3f7c640e54"
type: "fitness-fn"
label: "Lint findings held down"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
measure: "eslint"
metrics: |
  sarif.findings{tool=ESLint} == 0
  sarif.suppressed.external{tool=ESLint} <= 969
  sarif.suppressed.unjustified{tool=ESLint} == 0
scope: "holistic"
trigger: "pull-request"
---

ESLint reads all the code (npm run lint, tools/ci/lint.mjs), and the sensor eslint reads its SARIF. A finding recorded in eslint-suppressions.json counts as suppressed outside the code, one disabled by a comment as suppressed in it, any other as open; a record higher than what the file has fails npm run lint.

Threshold: no open finding, none disabled without a reason, and no more recorded ones than when the rules came. Lower the number as the record shrinks; it is never raised.

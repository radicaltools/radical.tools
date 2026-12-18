---
id: "9d5fcc16-85c3-48d8-a914-85a0d10bb291"
type: "fitness-fn"
label: "Known vulnerabilities only go down"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
measure: "npm-vulnerabilities"
metrics: |
  npm.vulnerabilities{scope=production} == 0
  npm.vulnerabilities{scope=development} <= 43
scope: "holistic"
trigger: "nightly"
---

The same audit at night, for the advisories published since. It files a finding and stops no pull request.

Threshold: none open in production at any severity, and in the development dependencies no more than were known when the audit came. Lower the number as they are fixed; it is never raised.

---
id: "dbf04f30-aa60-4d7c-818a-fb41188c24c3"
type: "adr"
label: "Known vulnerabilities held back by npm audit"
alternatives: |
  1. npm audit --audit-level=high as a CI step: no code, but the threshold lives outside the model, one exception cannot be made without turning the step off, and production and tools count alike.
  2. Only the vulnerabilities a pull request adds (GitHub's dependency review): never stops an unrelated change, but says nothing of an advisory published later about a package already here.
  3. Dependabot alerts: no code either, judged in GitHub's settings and not runnable locally. They can be turned on beside this.
  4. OSV-Scanner: more ecosystems and an exception file with dates, at the price of one more binary; this repository has npm only.
  5. A total as the only limit: one fixed vulnerability makes room for a new one.
consequences: "A severe vulnerability in what ships is seen on the next pull request, also one that did not bring it in: that pull request waits for the update or the acceptance. An acceptance is reviewed like code and runs out by itself. The development number has to be lowered by hand. The audit needs the npm registry; when it does not answer, nothing is measured and the check fails. The concern Software supply chain stays open: pinning, provenance and SBOMs are not decided here, nor how updates arrive (Dependency hygiene)."
context: "CodeQL and ESLint read the code written here; nothing looked at the 1,100 packages it is built from. The first npm audit found 51 vulnerable packages, 13 of them among the production dependencies, one critical. Updates within the same API removed most; what was left in production is Electron, 16 major versions behind. An advisory appears on any day, with no change in the repository, so a check that fails on one can stop a pull request that has nothing to do with it. npm audit counts packages, not vulnerabilities, and does not know an exception."
date: "2026-12-18"
decision: |
  The built-in sensor npm-audit (radical sense npm-audit) runs npm audit and measures each advisory once, apart for production and development dependencies. Two fitness functions judge it.
  
  On every pull request: no critical or high vulnerability in the production dependencies. It is fixed, or accepted in .radical/sensors/npm-accepted.json with the package, a reason and a date; after the date it is open again, and the entry of a package that is no longer vulnerable has to go.
  
  Every night: no open vulnerability of any severity in production, and no more in the development dependencies than the number recorded, which is lowered and never raised. The night files a finding and stops nobody.
  
  What a bundler takes into a package from devDependencies counts as development: a third-party package that ships belongs in dependencies.
status: "accepted"
---

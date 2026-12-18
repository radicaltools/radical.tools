---
id: "bc59cdb5-68a9-4733-9fb9-fab45d1db791"
type: "requirement"
label: "npm audit sensor"
action: "it shall measure the known vulnerabilities npm audit reports, each advisory once, apart for production and development dependencies: the open ones in all, by severity and by package, the accepted ones, and the dependencies audited, and judge no value"
ears_type: "event-driven"
rationale: "npm counts every package on the way to a vulnerable one, so one advisory reads as ten. A vulnerability in a build tool is not one in what people install, so the two are counted apart. ADR Sensors measure, the model decides."
trigger: "the npm-audit sensor runs in a project with a package-lock.json"
---

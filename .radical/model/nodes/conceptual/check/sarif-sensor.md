---
id: "a0423ad8-4998-4607-9eb3-3a378f3e1a30"
type: "requirement"
label: "SARIF sensor"
action: "it shall measure, for each tool, its open findings, the security findings among them (in all and by severity) and the others, the open findings of each rule, the suppressed findings and those suppressed in the code without a reason, and the rules the tool ran, and judge no value"
ears_type: "event-driven"
rationale: "SARIF is the format CodeQL, ESLint, Semgrep and most analysers write, so one adapter reads them all, and the limits live in the model instead of in each tool's configuration. ADR Sensors measure, the model decides."
trigger: "the sarif sensor reads the SARIF files of static analysers"
---

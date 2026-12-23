---
id: "7674b61f-6a1f-46b8-b4e4-6617c1424557"
type: "scenario"
label: "Linter errors counted without a script"
given: "the SARIF result of a linter with errors and warnings, one error suppressed, and a rule on complexity among them"
then: "it measures both under those names, warnings and the suppressed error left out, beside its own metrics; with a count it does not know it measures nothing and says which it knows"
when: "the sarif sensor reads it with --metric code.linter-errors=errors and --metric code.complex-functions=rule:complexity"
---

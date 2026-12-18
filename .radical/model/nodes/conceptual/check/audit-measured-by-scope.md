---
id: "079ec469-ffa0-4da5-9203-1e8c5c41c9e6"
type: "scenario"
label: "Audit measured by scope"
given: "a project with one vulnerable package in production that two others pull in, and another vulnerable one only among the development tools"
then: "each advisory counts once in its own scope and severity, and one found in both scopes counts as production"
when: "the npm-audit sensor runs"
---

---
id: "1f189f6f-779a-4072-85db-4665538f7bc7"
type: "scenario"
label: "Go package that only ends alike"
given: "a test bound in the folder `access`, and a report with a test of the same name in the package `core/access` alone of the two"
then: "the bound test counts as not run"
when: "`radical check` runs with the report"
---

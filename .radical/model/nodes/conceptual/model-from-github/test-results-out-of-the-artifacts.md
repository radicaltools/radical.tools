---
id: "c165ae34-c101-482b-9b44-ecfe681a4007"
type: "scenario"
label: "Test results out of the artifacts"
given: "a run whose artifact test-reports holds a report of 2 tests, 1 of them failed, and a radical-metrics file with 1 measurement"
then: "it gives test results with the 2 cases, that they are of CI and of which run, and the 1 measurement with the run in its context"
when: "the reader reads the results of that run"
---

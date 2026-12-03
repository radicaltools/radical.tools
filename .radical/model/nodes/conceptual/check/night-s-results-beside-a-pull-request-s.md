---
id: "5b41a3f8-367f-4bd8-b437-38d983ec56e9"
type: "scenario"
label: "Night's results beside a pull request's"
given: "test results of a pull request, a later night with its measurements, the history of earlier nights, and a condition against the baseline"
then: "the night's value and the history are kept beside the model, the condition is judged against the earlier nights alone, the night's test report is left out, and a night that cannot be read leaves the test results as they are"
when: "the results of CI are read, by the CLI and by the reader Studio uses"
---

---
id: "5684953e-8beb-4013-9866-b1134bbab963"
type: "scenario"
label: "Only the model checked"
given: "a strict model in order, with no test results"
then: "the first exits with status 0 and says that only the model was checked; the second exits with status 2"
when: "radical check runs with --model-only; then with --model-only and --report"
---

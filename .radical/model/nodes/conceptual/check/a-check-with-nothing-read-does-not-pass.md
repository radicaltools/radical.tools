---
id: "607fdaab-faad-4709-9db1-abf217b74447"
type: "scenario"
label: "A check with nothing read does not pass"
given: "a model with every rule an error and every goal at 100%, two scenarios bound to tests and a fitness function with a metric condition, and no test result or measurement"
then: "the first reports two checks-not-run errors, 2 scenarios waiting for tests and 1 fitness function for a measurement, and fails; the second and the third report them as warnings and pass"
when: "the model is checked; then with test-not-run and metric-not-measured warnings and no goals; then with a baseline that allows those waiting"
---

---
id: "90603286-f10e-4995-8d52-a18330665741"
type: "requirement"
label: "Missing results reported"
action: "report one checks-not-run finding for the tests and one for the measurements, each saying how many scenarios and fitness functions wait: an error when check.json makes test-not-run (for tests) or metric-not-measured (for measurements) an error whose baseline the number waiting exceeds, or sets a goal that waits for those results, and a warning otherwise, unless check.json sets checks-not-run itself; report an error too when goals read results and nothing in the model names a check; and take no baseline from it with --adopt or --ratchet"
ears_type: "unwanted-behaviour"
rationale: "A rule that did not run found nothing, so a check that read nothing passed. Evidence: packages/common/src/check/notRun.ts, index.ts"
unwanted_condition: "the model is checked without test results and its scenarios or fitness functions name tests, or without any measurement of a sensor and they state metric conditions that run on the check's event"
---

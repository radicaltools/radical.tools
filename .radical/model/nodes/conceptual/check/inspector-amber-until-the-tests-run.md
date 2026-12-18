---
id: "2e8a454a-aef0-4932-a304-30d5fcc04ed7"
type: "scenario"
label: "Inspector amber until the tests run"
given: "a model folder in Studio with the strict check.json, its scenarios bound to tests, a base, and no test results"
then: "at first the rail, the head and the verdict count what was not checked in the warning colour, and the Overview says the model has nothing to fix and gives the command that reads the tests; then they say nothing to fix in green"
when: "the user opens the Inspector; then test results in which every test passed come in"
---

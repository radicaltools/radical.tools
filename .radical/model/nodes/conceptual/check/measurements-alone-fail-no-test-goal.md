---
id: "8aa0a3e5-ad12-45de-8338-66f424e0c273"
type: "scenario"
label: "Measurements alone fail no test goal"
given: "a model with goals of 100% for requirements, ADRs and fitness functions, scenarios bound to tests, and a fitness function with a metric condition"
then: "the first lists the goal of requirements verified as not run and the goal of fitness functions as met; the second reports the goals of fitness functions and ADRs as unmet"
when: "it is checked with a measurement that holds and no test results; then with one that breaks the condition"
---

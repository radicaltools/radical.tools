---
id: "8cb4ceec-3fe8-4786-87a5-754d4d3bd117"
type: "scenario"
label: "Rule cases verify a scenario"
given: "a suite spec whose rule names a scenario, a test report holding that rule's case on each world, and a rule naming an id the model has not"
then: "the scenario counts as verified by the rule's cases, as when they were bound to it, and the rule with the unknown id is reported"
when: "radical check runs"
---

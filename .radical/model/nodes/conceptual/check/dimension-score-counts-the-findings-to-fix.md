---
id: "c0517f36-7d94-4f6e-9454-529bbbf4993a"
type: "scenario"
label: "Dimension score counts the findings to fix"
given: "a Completeness dimension whose metrics are all met in full, and 16 of the model's 50 fitness functions with a finding to fix of a rule no metric counts (measure with arguments)"
then: "the score is 68% (34 of 50), not met; findings to fix that point at no element keep a full score at 99%; without findings to fix the weakest metric stands"
when: "the Inspector scores the dimension"
---

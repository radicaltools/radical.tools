---
id: "085c0ecf-f2f1-46e4-b6dc-6fe6ae9b2b0c"
type: "scenario"
label: "One review beside conditions nothing measured"
given: "a model with one reviewed fitness function and five with a metric condition each, the strict check.json and no measurements"
then: "it reports one checks-not-run finding that waits for the five, no metric-not-measured, and a failed review is still an error"
when: "radical check runs after one radical sense review"
---

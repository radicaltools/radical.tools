---
id: "05e68a23-4276-4919-967e-c7691ae50897"
type: "scenario"
label: "Two jobs share the trigger"
given: "a model whose pull-request fitness functions measure with two sensors"
then: "each sensor runs in exactly one of the first two jobs, and the third is refused, naming the sensor and those there are"
when: "one job runs radical sense run with --only one of them, another with --except it, and a third with a misspelt name"
---

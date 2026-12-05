---
id: "69a44305-d30e-4490-8d6e-c8f332b3a6e5"
type: "scenario"
label: "Spec and implementation out of step"
given: "a suite spec that declares an action the implementation does not give, and an implementation with a rule the spec does not declare"
then: "the run fails before any sequence and names the action missing from the implementation and the rule missing from the spec"
when: "radical fuzz runs the suite"
---

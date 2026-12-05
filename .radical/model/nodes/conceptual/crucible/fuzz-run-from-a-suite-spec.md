---
id: "7b17fbc4-a4ec-4834-9d4b-04a374b469b2"
type: "scenario"
label: "Fuzz run from a suite spec"
given: "a suite spec with two worlds of their own seeds and runs, three weighted actions and two rules, and an implementation that gives those actions and rules by name"
then: "each world runs with the spec's seed and number of runs, and each rule is a test case of each world"
when: "radical fuzz runs the suite"
---

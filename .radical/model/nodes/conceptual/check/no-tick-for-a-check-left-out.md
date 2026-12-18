---
id: "9dcb138e-433d-4d1f-8463-b9710f741c37"
type: "scenario"
label: "No tick for a check left out"
given: "a model on the default rules whose scenario names a test, checked without results"
then: "the last line has a warning sign and says 1 was not checked, and GitHub gets an annotation; with the test's report the last line has the tick"
when: "radical check prints its result as text and for GitHub"
---

---
id: "30a79378-e533-4a0e-bec8-f5e07dc01b4b"
type: "scenario"
label: "Go test found by its package"
given: "a scenario bound to a test of a `_test.go` file, and the JUnit report of gotestsum, which names the test's package and no file"
then: "the scenario passes or fails as that test did, a subtest is found by its own name, and a test of the same name in another package changes nothing"
when: "`radical check` runs with the report"
---

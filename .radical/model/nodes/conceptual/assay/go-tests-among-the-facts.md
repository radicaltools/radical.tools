---
id: "4b1df56a-63d1-4bb8-9706-94273958b35c"
type: "scenario"
label: "Go tests among the facts"
given: "a repository with a Go module and the JUnit report of its tests, which names packages and no files"
then: "each test is a fact with the file and the line of its function, and a test no file of its package declares is left out"
when: "Radical Assay reads the repository's facts"
---

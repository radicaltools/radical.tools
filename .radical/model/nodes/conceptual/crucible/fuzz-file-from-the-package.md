---
id: "a7c2deb1-5f86-4c06-b3ed-a26371b105b8"
type: "scenario"
label: "Fuzz file from the package"
given: "the packed @radicaltools/crucible installed in a project of its own, once beside Vitest 4 and once beside Vitest 3.2"
then: "there is a test case for the world and one for each rule: the broken rule fails and names the rule, the other holds"
when: "the file runs"
---

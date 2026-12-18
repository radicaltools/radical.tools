---
id: "1756c743-17f1-4d4f-8db8-7f513d9cdba2"
type: "scenario"
label: "Vulnerable change refused"
given: "a CodeQL result with an open security finding, one whose security finding is accepted with a reason, and one accepted without a reason"
then: "the first and the last fail the check, and the second passes"
when: "the fitness functions of static analysis are checked"
---

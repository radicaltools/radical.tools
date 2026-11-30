---
id: "c15bdc9f-5d69-4545-8992-a42fa116d0be"
type: "scenario"
label: "Pack questions in two levels"
given: "an availability pack whose question \"Across zones?\" is of the second level, opened only by critical downtime, and whose zone redundancy decision and its fitness function depend on it"
then: "the first two ask only the target and bring the target and its fitness function; critical downtime asks both and brings all four; the Hub's wizard asks every question; a question's condition on a key the group does not ask, or an answer it does not offer, is a problem of the pack"
when: "it is imported for \"back within hours\", for no scope answer, for critical downtime, and in the Hub's own wizard"
---

---
id: "e9b98d8b-a696-4659-aeb4-db5f309c5e8d"
type: "scenario"
label: "Hub check after every stage"
given: "a model with an orders database, a run that decided no pack yet, and Hub packs of backup (every system), tenant isolation (several organisations), accessibility (consumers) and authentication"
then: "backup and tenant isolation wake, open for \"Orders DB\", and the rest are the AI's to propose; the prompt lists the raised packs, the scope questions of their groups and the other packs; decided packs are not offered again and a group is asked once"
when: "a stage ends and the Hub check plans, then again once tenant isolation and accessibility are decided"
---

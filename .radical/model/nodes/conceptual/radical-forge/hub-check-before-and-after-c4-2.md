---
id: "e9b98d8b-a696-4659-aeb4-db5f309c5e8d"
type: "scenario"
label: "Hub check before and after C4"
given: "a model with an orders database, a run that decided no pack yet, and Hub packs of backup (every system), tenant isolation (several organisations), accessibility (consumers) and authentication"
then: "only the last stage before C4 (Processes when Mockups is left out) and C4 are followed by a Hub check; backup and tenant isolation wake, open for \"Orders DB\", and the rest are the AI's to propose; the prompt lists the raised packs, the scope questions of their groups and the other packs; decided packs are not offered again and a group is asked once"
when: "a run's stages end, and the Hub check plans after the last stage before C4, then again once tenant isolation and accessibility are decided"
---

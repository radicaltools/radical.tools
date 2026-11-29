---
id: "60fae851-baf2-422e-907d-afd686cb47aa"
type: "scenario"
label: "Proposal that would not apply"
given: "Studio's Forge wizard on the Domain model stage"
then: "no proposal is put to the user, nothing is written, and the AI is told that change 2 failed, so nothing was written, and to fix the proposal before it asks the user"
when: "the AI proposes a refinement whose second change updates an element that does not exist"
---

---
id: "b29ee07c-350f-4390-b05f-96beb6037319"
type: "scenario"
label: "Stage fixes the issues it brought in"
given: "Studio's Forge wizard and an AI whose State machines stage adds a state machine with a state but no initial pseudostate and no entity"
then: "the AI gets one more round whose prompt lists the 2 issues the stage brought in, adds the initial pseudostate, and the stage's summary says \"Fixed 1 of the 2 issues it brought in; 1 left.\""
when: "the stage ends"
---

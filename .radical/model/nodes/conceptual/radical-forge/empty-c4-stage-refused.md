---
id: "cd090532-b8e7-4cb1-a8af-97e9e364f5e3"
type: "scenario"
label: "Empty C4 stage refused"
given: "an agent's Forge run at the C4 model stage, the stages before it done or left out"
then: "the first is refused, saying the stage added nothing whatever its summary says and that it is left out only when the user asks; the second completes with the one node added"
when: "the agent completes the C4 stage with a summary describing a web app, a REST API and a database, having added nothing, then adds the system and completes it again"
---

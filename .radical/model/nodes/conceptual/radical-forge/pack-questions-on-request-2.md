---
id: "5ca97c0f-f23a-4107-aa70-dfa56578d6e1"
type: "scenario"
label: "Pack questions on request"
given: "an agent's Hub check after the Requirements stage with Authentication proposed and the security group answered"
then: "it lists Authentication as picked, coming in unbound, with its own questions, and the questions of no other pack"
when: "the agent calls forge_hub_check with scope and propose, without apply"
---

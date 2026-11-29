---
id: "f0b36ef9-e38f-4761-9f86-8a9bea521e49"
type: "requirement"
label: "Calls after a refused add"
action: "Studio shall answer it with that reason, as a refusal and not as an error of the run"
ears_type: "ubiquitous"
rationale: "A live Forge stage's guard refused an event the Scenarios stage may not add, and the add_relation that followed in the same answer failed on its tempId and counted as an error."
unwanted_condition: "a call of an AI run names a tempId whose add_node in the same run was refused or failed"
---

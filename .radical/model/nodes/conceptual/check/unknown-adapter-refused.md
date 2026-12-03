---
id: "45c9af0c-6806-4082-a68b-32e92d66e9e9"
type: "requirement"
label: "Unknown adapter refused"
action: "exit with status 2, say why and list the registered adapters, and write no measurement"
ears_type: "unwanted-behaviour"
rationale: "The exit status 2 is the model's decision."
unwanted_condition: "`radical sense` names an adapter that is not registered, or the adapter cannot read its input"
---

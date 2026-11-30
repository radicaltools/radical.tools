---
id: "8ea04c14-630e-4a5d-a5ab-77a23bf1c0fa"
type: "requirement"
label: "Pack questions on request"
action: "the MCP server shall list the packs the groups' rules pick and the questions only of those packs, for the user to confirm before it brings them in"
ears_type: "event-driven"
rationale: "All the packs' questions at once made the Requirements stage's forge_clarify 99,363 characters, more than an agent reads."
trigger: "an agent calls forge_hub_check with scope answers"
---

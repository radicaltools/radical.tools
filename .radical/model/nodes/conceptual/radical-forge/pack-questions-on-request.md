---
id: "8ea04c14-630e-4a5d-a5ab-77a23bf1c0fa"
type: "requirement"
label: "Pack questions on request"
action: "the MCP server shall list the concern packs to pick from without their questions and say to call it again with the packs the user kept, and list the questions only of the packs named in its concerns argument"
ears_type: "event-driven"
rationale: "All the packs' questions at once made the Requirements stage's forge_clarify 99,363 characters, more than an agent reads: Claude Code saved it to a file the agent read in parts."
trigger: "an agent calls forge_clarify in the Requirements or Review stage of a Forge run"
---

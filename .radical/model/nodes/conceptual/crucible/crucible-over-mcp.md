---
id: "5a8b3f0d-314d-4aad-995d-2c8ad7c85cac"
type: "requirement"
label: "Crucible over MCP"
action: "the server shall run the matching radical CLI command (crucible init or status, fuzz, harden, explore prepare, verify or record) in the model's repository, with the repository's own radical or else the CLI of the server's version through npx, return the command's output and exit status unchanged, and refuse a call while another Crucible command of the same repository runs"
ears_type: "event-driven"
rationale: "The flow is the CLI's: the agent picks a step, and the command does it the same way every time."
trigger: "an agent calls a crucible_* tool of the MCP server"
---

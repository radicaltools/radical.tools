---
id: "db6e3c8d-599f-47ba-b58c-15d6006354c6"
type: "requirement"
label: "Plugin runs a pinned server"
action: "The Claude plugin \"radical-tools\" (apps/claude-plugin) shall run @radicaltools/mcp through npx at the exact version of the release, and the release script shall set that version with the others."
ears_type: "ubiquitous"
rationale: "Anthropic's directory refuses a launcher without an exact version. The plugin's own version is the product's."
---

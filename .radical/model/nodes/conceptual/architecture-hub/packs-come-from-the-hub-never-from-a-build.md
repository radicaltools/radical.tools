---
id: "bbea0f30-0aba-49ac-93a3-fd55adbf4335"
type: "requirement"
label: "Packs come from the Hub, never from a build"
action: "it shall read them from the project's Hub, with the one reader all tools share, and keep what it read with the time it did; no build of Studio, the CLI or the MCP server shall carry packs"
ears_type: "event-driven"
rationale: "One source: what the check asks for is what the import dialog offers. The Hub's own site shows the catalogue served beside it."
trigger: "a tool needs the concern packs"
---

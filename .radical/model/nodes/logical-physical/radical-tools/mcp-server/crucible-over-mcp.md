---
id: "babd3370-e4f8-4f30-88a7-6ffac90fc228"
type: "component"
label: "Crucible over MCP"
technology: "Node.js, node:child_process"
---

apps/mcp/src/crucible.ts: the crucible_* tools and the crucible prompt. Each tool runs one radical CLI command in the model's repository and returns its output; crucible_start adds the fixed steps of a cycle to radical crucible status.

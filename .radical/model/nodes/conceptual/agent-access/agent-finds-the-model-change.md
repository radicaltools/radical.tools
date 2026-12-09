---
id: "739482ab-124d-46d1-9124-821f153eeeb0"
type: "need"
label: "Agent finds the model change"
kind: "stakeholder-note"
source: "Product owner, 2026-10-16"
---

A new requirement is a change in the model, and the agent implements the change, that is the delta between the current and the new model. The product owner needs a way to help agents find what has changed.

The way: a get_changes tool over MCP and radical diff on the command line, comparing the model folder with its version in git. get_changes is about the model, not about views and positions.

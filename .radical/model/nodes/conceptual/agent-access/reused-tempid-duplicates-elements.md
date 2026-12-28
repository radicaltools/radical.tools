---
id: "74c30a28-7ce8-4f09-93a6-b8a07001841b"
type: "need"
label: "Reused tempId duplicates elements"
kind: "stakeholder-note"
source: "GitHub issue #463, TheLastFix"
---

An agent that writes a model in bulk must end with one element for each it meant to add, and a mistake of its script must fail loudly.

Issue #463, "[Bug] Duplicate code elements silently created when a tempId is reused in the same radical MCP run" (2026-12-27):
"During a bulk write session through the radical MCP (mcp__radical__add_node), the component Trigger Automation ended up with two nodes per code element". "One set carried the business relations (satisfies, interacts), the other was relation-less. No error, no finding: radical check does not report same-label duplicates, and nothing links the orphan set, so the corruption is only visible by manual inspection."
Expected: "the server rejects the second add_node whose tempId was already registered in the current run (error: tempId already used)", or "it reuses/merges onto the already-resolved node". "In both cases the model ends with exactly one node per creation intent, and any scripting mistake fails loudly instead of duplicating."
Actual: "The second add_node succeeds: the server registers the same tempId a second time, and both later resolve to distinct real nodes (two UUIDs)."
Also: "a tempId created in tool run A and referenced by add_relation in tool run B does not resolve — the relation is silently not created".
Suggested: "(1) fail on tempId reuse within a run; (2) fail (or warn) when an add_relation references an unknown tempId; (3) optionally a duplicate-label check rule in radical check."
Environment: radical MCP server 0.8.0, macOS, a coding agent writing through scripted tool calls.

Seen on reproducing it: an add_relation with an unknown tempId does answer with an error, "unknown sourceId"; the error does not say that a tempId ends with the server's process, which is what a script that starts a server for each run meets.

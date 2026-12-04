---
id: "2d08e48f-1365-49a7-8b04-b7dfac073e28"
type: "requirement"
label: "Finding changed elsewhere kept"
action: "Studio shall write nothing, say that the finding changed elsewhere, and show it as the file now holds it"
ears_type: "unwanted-behaviour"
rationale: "radical harden, an agent over MCP and Studio write the same files; the last writer must not undo a hardened or fixed status it never saw."
trigger: "a finding's file changed on disk after Studio read it, when the user saves a status or notes"
unwanted_condition: "a finding's file changed on disk after Studio read it, when the user saves a status or notes"
---

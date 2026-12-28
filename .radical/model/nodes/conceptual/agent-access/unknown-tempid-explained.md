---
id: "96aa79ca-a43f-4afc-93ea-0c3727b3f626"
type: "requirement"
label: "Unknown tempId explained"
action: "write nothing and answer with an error that names the id and says that a tempId lasts only for the AI run or the MCP server process that added it, so the element's real id is needed"
ears_type: "unwanted-behaviour"
rationale: "An agent's script that starts a server for each run finds the tempIds of its last run unknown; \"unknown sourceId\" alone did not say why, and 65 relations stayed missing until they were written with real ids. Evidence: packages/common/src/ai/tools/types.ts (unknownIdHint)."
unwanted_condition: "a relation's end, or the parent of a new element, is given as an id that is neither in the model nor a tempId of the session"
---

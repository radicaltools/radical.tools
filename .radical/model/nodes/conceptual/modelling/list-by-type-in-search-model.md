---
id: "c85f288e-8e15-4419-97ab-00a55afb0804"
type: "requirement"
label: "LIST by type in search_model"
action: "search_model shall answer as LIST NODES WHERE type = that type, keeping any WHERE (joined with AND), LIMIT and FULL that follow"
ears_type: "event-driven"
rationale: "A live Forge run in Studio made five search_model calls such as LIST SCENARIOS and LIST REQUIREMENTS WHERE type = \"requirement\" LIMIT 20, each refused as an unsupported query."
trigger: "the AI or an agent queries the model with LIST followed by a node type, singular or plural (LIST REQUIREMENTS, LIST FITNESS-FNS)"
---

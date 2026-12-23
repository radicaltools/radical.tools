---
id: "54fbd45f-199b-41c2-8670-cfd0d756eb97"
type: "requirement"
label: "AI proposes packs before their triggers fire"
action: "the AI shall look over the model and the Hub's other packs and propose those whose triggers cannot fire yet that the system plainly needs, each with its reason; each shall then be switched on or off by the project profile as a raised pack is, and one brought in before the elements it is about exist shall come in unbound"
ears_type: "event-driven"
rationale: "Triggers see only what the model holds: no database before the C4 stage."
trigger: "the Hub check after a Forge stage runs"
---

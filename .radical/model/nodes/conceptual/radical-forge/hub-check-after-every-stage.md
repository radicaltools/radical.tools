---
id: "19d13394-d3e4-4b75-9149-2a3c786325dc"
type: "requirement"
label: "Hub check after every stage"
action: "Radical Forge shall check what the model needs from the Hub's concern packs before the next stage: the packs whose trigger finds elements no decision settles, and those the AI proposes; the first time a pack's group comes up it shall ask the group's scope questions, each starting at the answer the AI takes from the description, marked with its words; it shall check the packs the groups' rules pick and, once the person confirms, bring in those kept, bound where their trigger points or unbound until the C4 stage binds them, record the raised ones left out as not needed in one ADR, and ask about no decided pack again; the next stage shall wait for it"
ears_type: "event-driven"
rationale: "The C4 model sometimes depends on the concerns: a decision such as an identity provider or a key per tenant has to be known before the containers are drawn."
trigger: "a stage of a Radical Forge run is completed, in Studio or over MCP"
---

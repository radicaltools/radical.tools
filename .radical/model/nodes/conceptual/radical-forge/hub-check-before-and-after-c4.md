---
id: "19d13394-d3e4-4b75-9149-2a3c786325dc"
type: "requirement"
label: "Hub check before and after C4"
action: "Radical Forge shall check what the model needs from the Hub's concern packs: the packs whose trigger finds elements no decision settles, and those the AI proposes; it shall ask the project profile first, each question starting at the answer kept with the model or the one the AI takes from the description, marked with its words; it shall check the packs the profile switches on and, once the person confirms, keep the profile with the model and bring in the packs kept, bound where their trigger points or unbound until the C4 stage binds them, record the raised ones that are on and left out as not needed in one ADR, and ask about no decided pack again; the C4 stage shall wait for the first check and the stages after C4 for the second, and the stages before C4 shall go on without one"
ears_type: "event-driven"
rationale: "The stages before C4 model what the system does; the Hub matters for how it is built. Before C4 the architecture builds on the decisions that shape it (an identity provider, a key per tenant); after it, its containers and stores raise the packs about them."
trigger: "the stages of a Radical Forge run before the C4 stage are done or left out, and again when the C4 stage is done, in Studio or over MCP"
---

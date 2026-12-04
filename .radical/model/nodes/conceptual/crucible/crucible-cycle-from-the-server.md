---
id: "e8e3ef62-9713-4ea4-adff-0f71d352cd9a"
type: "requirement"
label: "Crucible cycle from the server"
action: "the server shall return the state of the repository's Crucible (whether its settings exist, the fuzz files, the findings by status and the open ones) and the fixed steps of a cycle (set up, fuzz, survey, explore, verify and record, fix, harden and gate, bind, check), marking the two steps that need an agent (exploring and writing a fix) and naming the command that checks each of them"
ears_type: "event-driven"
rationale: "A cycle runs the same way whichever agent drives it, and what an agent does is always checked by a command after it."
trigger: "an agent calls crucible_start"
---

---
id: "a3bd4fa2-5d96-4bf3-b971-48350f0dc71c"
type: "requirement"
label: "Unaddressed concern reported"
action: "report concern-unaddressed once for that concern, naming those elements and listing the pack's questions"
ears_type: "event-driven"
rationale: "The Hub as a critic: it knows which concerns a model of this shape must decide and asks the questions that decide them, in CI and in Studio's Inspector, where the check runs. ADR Hub concern packs and critic."
trigger: "radical check runs on a model in which the trigger of a concern pack that is on for the project profile, or any pack without a profile, finds elements that no ADR marked with that concern constrains, directly or through an element that contains them"
---

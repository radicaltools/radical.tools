---
id: "5c2711e5-0310-4b18-afab-d0738f1e37f8"
type: "requirement"
label: "The profile is kept with the model"
action: "write the answers to profile in the model's check.json, leaving its rules and goals as they are; for a model that has no folder, keep them with the browser's list of models; take them along when the model moves between the browser and a folder; refuse an answer the question does not offer; and say so when the answers could not be kept"
ears_type: "event-driven"
rationale: "Kept beside the rules it shapes, it is reviewed and versioned with them."
trigger: "the profile's questions are answered in Studio's Hub dialog, at Radical Forge's Hub check, or by an agent over MCP"
---

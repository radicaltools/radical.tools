---
id: "de79f31d-f5ff-4fb0-91e8-08603790d00f"
type: "requirement"
label: "Implementation follows its spec"
action: "the engine shall take the worlds, seeds, runs, longest sequences and action weights from the spec, and fail, naming each one, when the spec declares an action or rule the implementation does not give or the implementation gives one the spec does not declare"
ears_type: "event-driven"
rationale: "The TypeScript is only the spec's implementation, so it cannot hold settings of its own or check what the spec does not say. Failing on a difference, rather than warning, is the model's decision."
trigger: "radical fuzz runs a suite that has a spec"
---

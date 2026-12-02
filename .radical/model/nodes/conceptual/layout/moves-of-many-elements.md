---
id: "a87739e1-e84f-446a-8183-d78683ddd5bc"
type: "requirement"
label: "Moves of many elements"
action: "Smart Layout shall try to close an empty band of the diagram or of a frame, moving everything past it at once, and, on views of up to 80 elements, to put an element with a slanted line beside what it relates to and to swap it with another of its level however far off, and take the one that lowers the cost of the whole layout most."
ears_type: "event-driven"
rationale: "A person closes a gap by moving everything past it. One element at a time cannot: each step makes the diagram worse until the last. Assumed, not asked: 80 elements is the model's decision, since each try is judged on the whole layout."
trigger: "no small move helps any more on a view Smart Layout tidies"
---

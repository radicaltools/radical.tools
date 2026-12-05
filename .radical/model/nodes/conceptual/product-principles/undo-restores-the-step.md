---
id: "7d2f01a4-39f3-4d43-9517-75b3683a3dbd"
type: "requirement"
label: "Undo restores the step"
action: "Studio's Undo shall give back the model as it was before the step it undoes, places within 0.5 px, and a chain of undos and redos shall walk through the same states"
ears_type: "ubiquitous"
rationale: "Rule undoRestores of the invariants suite (.radical/crucible/suites/invariants.json), one of the rules of docs/EXPLORATORY-TESTING.md, \"How to tell that something is wrong\". The person asked for each rule to have its requirement and scenario; the wording is the model's decision. The tolerance of 0.5 px for places is the model's decision, as the suite checks it."
---

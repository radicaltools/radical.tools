---
id: "9a8224e3-d0be-498d-870a-2bf1979f527e"
type: "requirement"
label: "Repeated element reported"
action: "warn about the elements of the model's own that have the same type and the same name, letter case and spaces aside, in the same parent, in one finding for each name that repeats, with the steps of a process and the pseudostates of a state machine left out"
ears_type: "ubiquitous"
rationale: "A list of writes run twice leaves every element twice, the second without relations, and no other rule sees it. A process may do the same step twice, and pseudostates are told apart by their kind. Evidence: packages/common/src/check/rules.ts (duplicate-label)."
---

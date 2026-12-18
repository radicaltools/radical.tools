---
id: "4f280e54-f07d-4d50-890b-b2b37b7b4a24"
type: "scenario"
label: "A run on an event nothing is triggered on"
given: "a model with one fitness function triggered on nightly and one continual"
then: "it says that none is triggered on weekly, names nightly, and says that one is continual or temporal and not run"
when: "radical sense run --trigger weekly runs"
---

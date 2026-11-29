---
id: "8ecdce14-33c6-4e74-8a43-9ed680200a2d"
type: "scenario"
label: "Missing expectation fails the brief"
given: "a model of a Forge run and a test brief that expects a requirement quoting \"three days\" and a state machine of the reservation"
then: "the brief fails naming the missing expectation, and passes once the model has it"
when: "the harness checks the model against the brief and the model has no such requirement"
---

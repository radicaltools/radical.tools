---
id: "3b520b58-110b-4bc4-8ad1-002d6156912e"
type: "scenario"
label: "Forge live workflow only by hand"
given: "the repository's Forge live workflow"
then: "it starts only on workflow_dispatch, with the model as an input and the key from a secret"
when: "its triggers are read"
---

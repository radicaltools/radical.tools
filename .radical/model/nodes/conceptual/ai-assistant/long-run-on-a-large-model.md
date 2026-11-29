---
id: "a7653e53-bcdf-4100-b19e-5a8507c9b2f5"
type: "scenario"
label: "Long run on a large model"
given: "a model of 3,000 elements and a run whose AI calls tools for 20 rounds"
then: "the model's snapshot is in the conversation once, at most 60,000 characters long, and the last request is longer than the first by no more than the rounds' tool calls and results; the history the run returns for the next prompt carries no snapshot"
when: "the AI assistant sends each round's request to the provider"
---

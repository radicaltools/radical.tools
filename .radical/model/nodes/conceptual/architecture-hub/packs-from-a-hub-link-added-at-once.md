---
id: "c654cbb0-9875-4bc6-8a6a-ae0e1799961a"
type: "scenario"
label: "Packs from a Hub link added at once"
given: "a model whose accepted ADR decides on secrets, opened from a Hub link that names the Authentication, CI/CD, Dependencies and Secrets packs"
then: "one list showed the four, Secrets unticked and named as decided; the model has the decisions of Authentication and CI/CD, the second with the answer picked, each with its view in the folder Concerns; it has none on dependencies, still one on secrets, and the view open lists nothing new; and one Undo takes both packs out"
when: "the user unticks Dependencies, picks another host in CI/CD and adds the packs"
---

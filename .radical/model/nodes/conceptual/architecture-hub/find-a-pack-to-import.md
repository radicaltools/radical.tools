---
id: "d222910a-9cdd-4ba2-a75f-9bb74f2aa5d4"
type: "scenario"
label: "Find a pack to import"
given: "a model is open and the Hub's catalogue of concern packs is served"
then: "the dialog lists the packs with the concern groups on its side, each with the number of packs matching the search; only the picked group's packs matching the search are shown; the dialog keeps its size; a pack made for another metamodel is marked Other metamodel, and Secrets names the decision the model has already"
when: "the user opens Import from Hub… under Models, picks the Data group, searches for Authentication, and looks at the cards on a model of another metamodel, or on one whose accepted ADR decides on secrets"
---

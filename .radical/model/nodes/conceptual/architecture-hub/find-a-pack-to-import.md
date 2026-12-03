---
id: "d222910a-9cdd-4ba2-a75f-9bb74f2aa5d4"
type: "scenario"
label: "Find a pack to import"
given: "a model is open and the Hub's catalogue of concern packs is served"
then: "the dialog lists the packs with the concern groups on its side, each with the number of packs matching the search; only the picked group's packs matching the search are shown; the dialog keeps its size; a pack made for another metamodel is marked Other metamodel and a pack added in this session is marked Added"
when: "the user opens Import from Hub… under Models, picks the Compliance group, searches for Authentication, and on a model of another metamodel or after adding one of two packs looks at the cards"
---

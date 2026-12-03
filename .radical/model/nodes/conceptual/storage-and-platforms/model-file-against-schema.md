---
id: "8941a80f-9fe2-42a1-b42a-d36d1aa3ce2e"
type: "scenario"
label: "Model file against schema"
given: "The VS Code extension's manifest gives files named `*.c4.json` and `*.radical` the schema it ships, c4.schema.json"
then: "the example passes; the changed model is marked at `/nodes/0`; an unknown element type, a text where a number belongs and an unknown key are marked where they are; the schema describes each key of a model, an element and a relation, for completion"
when: "the example model `example/demo.radical` is checked against that schema, and again with the `label` of its first element removed"
---

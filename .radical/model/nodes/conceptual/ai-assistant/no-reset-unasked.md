---
id: "611ce232-9f34-4dcf-8737-d6d16bb2c3f7"
type: "scenario"
label: "No reset unasked"
given: "a model with two elements and an assistant asked only to add a system"
then: "the request carries the rule that reset_diagram is used only when the user explicitly asks to start from scratch or replace the whole model, in the instructions and on the tool; the first run erases nothing and the earlier elements stay; the second erases the model once and keeps only what it adds after"
when: "the run is sent to the provider and the model answers with add_node, and in another run, asked to start from scratch, with reset_diagram first"
---

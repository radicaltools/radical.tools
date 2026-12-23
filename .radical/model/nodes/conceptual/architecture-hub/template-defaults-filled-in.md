---
id: "f406e2c0-8c4e-4f57-966a-4da026dac867"
type: "requirement"
label: "Template defaults filled in"
action: "The Hub shall show each {{KEY}} placeholder as the parameter's default value, or its hint when there is no default, as plain text without the braces, and leave a placeholder with neither as {{KEY}}."
ears_type: "state-driven"
precondition: "a concept with template parameters is shown in the Hub"
rationale: "A pack has to read as a finished decision, and braces around half of its words get in the way. What can be changed is told by the pack's questions, shown beside it, and Studio's import asks for the real values. Evidence: apps/hub/src/conceptToDiagram.ts (substituteTemplateDefaults), apps/hub/tests/hubViewer.test.ts"
---

---
id: "2d243188-d2b9-4f06-85dd-d6edd152846c"
type: "scenario"
label: "Forge over MCP lists what fails the check"
given: "a Forge run over MCP on a folder whose check.json makes requirement-unsatisfied and scenario-without-metrics errors, with a requirement no element satisfies"
then: "both list requirement-unsatisfied with the requirement, leave out scenario-without-metrics, and say the model does not pass its check.json yet; open concerns, when there are any, are listed to settle only when the description calls for them, without failing the run"
when: "the agent completes the Review stage and calls forge_finish"
---

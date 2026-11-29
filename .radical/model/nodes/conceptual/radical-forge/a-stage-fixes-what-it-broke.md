---
id: "4a77ecbb-4feb-4ed0-aced-44f7daa81f8c"
type: "requirement"
label: "A stage fixes what it broke"
action: "Studio shall give the AI those issues and one round of tool calls to fix them, under the same guard as the stage, and say in the stage's summary how many it fixed and how many are left"
ears_type: "event-driven"
rationale: "Over MCP the procedure has the agent call get_issues and fix what the stage broke (a state machine without an initial state, …) before it completes the stage."
trigger: "a stage of Studio's Radical Forge wizard ends with issues of the model, as get_issues lists them, that the model did not have before the stage"
---

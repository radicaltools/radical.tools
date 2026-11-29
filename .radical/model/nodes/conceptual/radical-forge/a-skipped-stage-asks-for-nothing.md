---
id: "1cfc1aa2-2d77-4fc9-baff-a34285969cb5"
type: "scenario"
label: "A skipped stage asks for nothing"
given: "a Forge run over MCP with one requirement and no scenario, and the Gherkin scenarios stage skipped"
then: "its brief lists no gap \"No scenario verifies requirement\" for that requirement"
when: "the agent generates the C4 model stage"
---

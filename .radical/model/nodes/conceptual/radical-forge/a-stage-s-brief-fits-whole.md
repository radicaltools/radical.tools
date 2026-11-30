---
id: "38472975-4e2d-4658-83ba-71f594baf0a6"
type: "scenario"
label: "A stage's brief fits whole"
given: "a model of 300 requirements and a Forge run over MCP"
then: "the Requirements brief is under 45,000 characters, holds the modelling rules, the requirement type's line with its properties and the derives relation with its quote, the other node types by id, and no icon of Studio's; the Domain model brief after it is under 45,000 characters and points at the rules of the first brief instead of repeating them"
when: "the agent calls forge_generate for the Requirements stage"
---

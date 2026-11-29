---
id: "5ca97c0f-f23a-4107-aa70-dfa56578d6e1"
type: "scenario"
label: "Pack questions on request"
given: "a Forge run's Requirements stage over MCP, with the Hub's concern packs"
then: "the first lists the packs without their questions and says to call again with the packs kept; the second lists the questions of the Authentication pack and of no other pack, and is shorter"
when: "the agent calls forge_clarify, then again with concerns naming the Authentication pack"
---

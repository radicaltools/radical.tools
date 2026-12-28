---
id: "bd0e0c8c-ac0c-456a-b166-6ec17d56f38c"
type: "scenario"
label: "tempId of an earlier server process"
given: "a model with an element that an earlier MCP server process added with a tempId"
then: "the call is an error that names the tempId and says it lasts only for the process that added it, and no relation is written"
when: "a new server process is asked for a relation from that tempId"
---

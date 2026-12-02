---
id: "d81ebfe7-0af3-4c82-9b2b-641d7c436740"
type: "scenario"
label: "Client passes --folder=path"
given: "a folder that does not exist yet"
then: "the server answers and works on a model in that folder"
when: "a client starts the MCP server with --folder=<that folder>"
---

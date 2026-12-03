---
id: "2c2556c6-9a13-4bf6-a09d-ba1f198380ed"
type: "scenario"
label: "Agent reads and edits the model"
given: "the `.mcp.json` of the repository and its model folder `.radical/model`"
then: "the server `radical-architecture` is the MCP server of the repository itself (apps/mcp) started on `.radical/model`, the tools return the containers of radical.tools (CLI, MCP server, Desktop app among them) and at least one ADR, requirement and fitness function, and the added need is read back from the files of the folder"
when: "an agent opens the folder with the tools of the MCP server (the test on a copy), lists the containers, ADRs, requirements and fitness functions, and adds a need"
---

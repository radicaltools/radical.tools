---
id: "15c8d08f-49f1-4a55-b135-2e241c105c71"
type: "scenario"
label: "Plugin in an empty project"
given: "a git repository with no model, and the server started as .mcp.json of the Claude plugin says, from the build in place of the npm package"
then: "first only start_model is listed and nothing is written; then the model is in .radical/model with the system in it; after the restart every tool but start_model is listed and the system is still there"
when: "a client lists the tools, calls start_model, adds a system, and starts the server again"
---

---
id: "01dc3bde-55f4-4194-98f5-5bd37f9aae20"
type: "scenario"
label: "Project without a model"
given: "a git repository with no model"
then: "only start_model is listed and nothing is written; after the call .radical/model holds a new empty model, every tool but start_model is listed and the summary answers"
when: "a client starts the MCP server in it without --folder, lists the tools, calls start_model and then get_model_summary"
---

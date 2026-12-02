---
id: "788429b9-c7ca-4a64-8b6c-49d0cbe096a2"
type: "requirement"
label: "Server waits without a model"
action: "the MCP server shall start, write nothing and offer one tool, start_model"
ears_type: "event-driven"
rationale: "A plugin runs its server in every project, also where nobody wants a model. Ending with an error showed the user a failed server in each. Assumed, not asked: the project is CLAUDE_PROJECT_DIR where the client sets it, else the working directory."
trigger: "the MCP server starts without --folder and finds no model folder for the project"
---

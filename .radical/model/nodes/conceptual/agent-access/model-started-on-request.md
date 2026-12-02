---
id: "853f424e-8a83-46f1-9c4a-8d24992506bf"
type: "requirement"
label: "Model started on request"
action: "the MCP server shall open the project's model, or write a new empty one into .radical/model of the project or into the folder named, and then offer all its tools in place of start_model; it shall refuse the home folder and the file system's root unless a folder is named"
ears_type: "event-driven"
rationale: "The model is made only when the user asks for it. A client started outside a project has the home folder or / as its working directory, where a model was not meant. Assumed, not asked: the refusal, and a model made meanwhile by someone else is opened, not replaced."
trigger: "an agent calls start_model"
---

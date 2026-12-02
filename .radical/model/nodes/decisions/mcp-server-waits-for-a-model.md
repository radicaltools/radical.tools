---
id: "0bfb2117-b40c-4a88-91c4-dc9d3f5691ee"
type: "adr"
label: "MCP server waits for a model"
alternatives: "A model made at once: a .radical folder in every project opened. A folder asked at install: one model for all projects. All tools listed and each refusing without a model: some seventy tools in the context of projects that do not use them."
consequences: "A project without a model gets no file and no failed server. The agent has one tool call more before the first model. Clients that do not re-read the tool list on tools/list_changed need a reconnect after start_model."
context: "A plugin starts the MCP server in every project. Without a model the server ended with an error."
date: "2026-12-02"
decision: "Without --folder and without a model the server starts with one tool, start_model, and writes nothing until it is called. It looks for the model from CLAUDE_PROJECT_DIR, else the working directory. With --folder nothing changes: a missing or empty folder becomes a model."
status: "accepted"
---

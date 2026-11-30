---
id: "0c10fc56-3fd0-42e9-9ce4-1c0b8369da64"
type: "requirement"
label: "Only the user leaves out C4 and Review"
action: "the MCP server shall refuse the call, saying that only the user leaves these stages out and how to record their words, or that the C4 stage is to draw the architecture first, and shall still let the agent leave out the other stages with its own reason"
ears_type: "unwanted-behaviour"
rationale: "In a live run the agent over MCP left out C4 and Review after States, citing \"token constraints\" it did not have, and the run ended with no architecture and nothing reviewed (2026-11-30). In the next live run, with that refused, the agent completed C4 with +0 nodes while its summary described a web app, an API and a database. The words are read from the need without a model, as quotes are."
unwanted_condition: "an agent calls forge_skip_stage for the C4 model or Review stage without the user's words asking to finish without it, recorded word for word in the run's need, or calls forge_complete_stage for a C4 model stage that added nothing to the model"
---

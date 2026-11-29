---
id: "f0a74048-900c-4745-8afb-3e38d8c66843"
type: "requirement"
label: "Prompt bounded on large models"
action: "The AI assistant shall send the model's snapshot once per run, no longer than 60,000 characters, so that a request does not grow with the number of tool-calling rounds of the run or the turns of the conversation before it."
ears_type: "ubiquitous"
rationale: "A Forge stage takes up to 20 rounds; a full snapshot added on every round and kept in the conversation made a run on a large model 415,262 tokens, over the provider's 200,000. A model too large for the bound is sent as its elements' ids, types and labels, or as counts with a pointer to search_model. The bound of 60,000 characters is a design decision, the one the MCP Forge brief already used, not the person's words."
---

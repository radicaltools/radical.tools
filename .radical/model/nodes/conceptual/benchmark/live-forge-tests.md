---
id: "3b6a2183-f277-48fa-a0f2-4ee1d96e9523"
type: "requirement"
label: "Live Forge tests"
action: "the harness shall run Radical Forge on each test brief with a real model, claude-haiku-4-5 unless another is chosen, in Studio through the API with an API key in its AI settings as Studio's users do (the questions skipped, the proposals accepted), and through an agent (Claude Code headless over the MCP server, on the Claude Code login of whoever runs the tests, a subscription, the key kept from it, a simulated product owner answering its questions), and write a report of each run with its model, the tokens or cost it took, how the agent signed in and what the checks found"
ears_type: "event-driven"
rationale: "Scripted tests do not tell whether a change to Forge's prompts or tools makes it worse with a real model; a full run takes 4–6 million haiku tokens, so it is run on demand. Haiku is the person's default; another model is picked per run. claude-haiku-4-5 is the API's id of the Haiku the person named, the model's choice."
trigger: "a maintainer starts the live Forge tests (npm run forge:live in apps/bench, or the Forge live workflow by hand)"
---

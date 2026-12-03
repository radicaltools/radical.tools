---
id: "16adf143-7fb8-4aeb-8eaf-cf3ff1483e69"
type: "scenario"
label: "Harness run with stand-ins"
given: "the live Forge harness in a repository of stand-ins for the Playwright run of Studio, Claude Code and the API, an API key set and no model chosen"
then: "the Studio run is started on the brief with the key and `claude-haiku-4-5`; Claude Code is started headless with `claude-haiku-4-5` over the MCP server on `.radical/model` and a product owner, without the key; each run is judged on the API with the key; the report names the model, the counts and the check of each run, the tokens and the cost, how the agent signed in (Claude Code login) and the expectation each run misses, and the run fails; with sonnet chosen everything runs on `claude-sonnet-5-5`, and without a key nothing starts"
when: "a maintainer starts `npm run forge:live`"
---

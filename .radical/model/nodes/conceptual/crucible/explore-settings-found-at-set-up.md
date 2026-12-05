---
id: "265035f2-915d-42c8-9d5c-ce9e32c1f57e"
type: "requirement"
label: "Explore settings found at set up"
action: "the CLI shall write the \"explore\" settings of an exploration round and the \"runners\" of radical harden into .radical/crucible/crucible.json, found only from the repository's files (the root package.json's scripts and dependencies, the lockfile, the Vite and Playwright configs, the brief and known-issue files, the model folder), add them to settings that lack them and keep those that have them, and say what each setting was found from, what it could not find, and what to check apart from that (no build script, which is right for a product that needs no build, and whether a start script listens on PORT)"
ears_type: "event-driven"
rationale: "Answering \"tak, opcja 2\" in the need, the person chose that crucible_init --explore writes these settings itself rather than the MCP procedure describing them for the agent, which keeps the flow deterministic. \"explore\" and \"runners\" are the two sections of crucible.json the question named; which files the command reads them from is the model's decision. The same repository always gives the same settings, and the agent only corrects what the command says it could not find."
trigger: "the user runs radical crucible init --explore (crucible_init with explore over MCP)"
---

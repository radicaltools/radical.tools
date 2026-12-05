---
id: "7e46e612-a47d-493b-ad85-989e27a80379"
type: "need"
label: "Crucible for other projects"
kind: "stakeholder-note"
source: "Product owner, 2026-12-04"
---

Q: What does the test framework in Radical look like? (answered: Vitest and Playwright, tests bound to the model, radical check, and beside them Crucible and the benchmark)
A: "ah .. ok .. I mean crucible ... what is missing to add it to the radical tools toolset and advertise it? ... we have forge and assay ..."

Q: Start with a trial on radical.demo?
A: "yes" (no requirement)

Q: The trial on radical.demo, as a new user with only the published packages, found: the package does not install in a project with Vitest 3; a hardened finding's test silently does not exist, because the fuzz file must load the findings itself, and the gate passes it as "Without the fix: passed"; radical.tools' own fuzz file reads its findings from crucible/findings, a folder that is gone; explore prepare fails with a stack trace when a project without a build copies itself whole; the package's README does not explain worlds, prepare, the context or the replay of findings. Start with fixes 1–4 and 5 (the README) on one branch?
A: "yes" (no requirement)

Q: (none: a message while the fixes were made)
A: "ok I will not be at the computer for the next 2 hours, make sure the laptop does not sleep (no requirement)

make all the changes needed to release crucible as a full tool of the radical.tools family ... available through mcp ... etc ....

make sure the flow is deterministic, minimise the impact of AI wherever possible ....."

Q: A crucible.json from crucible_init has no "runners" and no "explore", so crucible_explore_prepare (step 3 of the MCP procedure) has no settings. Two fixes: 1) the MCP procedure describes how the agent writes "explore" and "runners" from the project's package.json; 2) crucible_init --explore finds the build and dev/preview scripts and writes a skeleton of the section. I prefer 2: the result is deterministic and the agent only corrects it. Add it to PR #422?
A: "tak, opcja 2" (no requirement)

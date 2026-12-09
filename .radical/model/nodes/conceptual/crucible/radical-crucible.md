---
id: "d61164ac-ff91-4c94-b7dd-0cdc5226e5df"
type: "need"
label: "Radical Crucible"
kind: "stakeholder-note"
source: "Product owner, 2026-10-21 and 2026-10-22"
---

radical.tools needs a testing framework as a new member of the Radical family, Radical Crucible (named after Radical Forge): fuzzing and exploratory testing first of all, and then writing (deterministic) e2e tests. It is built first for how testing is done in radical.tools itself, then closed in the Radical Crucible frame.

- All three parts come in turn, a pull request each (fuzz, then harden, then explore).
- The radical CLI prepares and checks, the agent session starts the agents.
- Findings are files in .radical/crucible/findings/.

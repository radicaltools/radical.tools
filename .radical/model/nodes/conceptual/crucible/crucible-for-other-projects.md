---
id: "7e46e612-a47d-493b-ad85-989e27a80379"
type: "need"
label: "Crucible for other projects"
kind: "stakeholder-note"
source: "Product owner, 2026-12-04"
---

Radical Crucible needs to become a full tool of the radical.tools family, next to Radical Forge and Radical Assay: released, available through MCP, documented and advertised, and usable in any other project by a new user who has only the published packages. That takes all the changes needed to release Crucible as a full tool of the radical.tools family.

- The flow must be deterministic, and the impact of AI minimised wherever possible: where a step can be done by the CLI, the CLI does it and the agent only corrects the result.
- A trial on radical.demo, as such a new user, showed what blocks this today: the package does not install in a project with Vitest 3; a hardened finding's test silently does not exist, because the fuzz file must load the findings itself, and the gate passes it as "Without the fix: passed"; radical.tools' own fuzz file reads its findings from crucible/findings, a folder that is gone; explore prepare fails with a stack trace when a project without a build copies itself whole; and the package's README does not explain worlds, prepare, the context or the replay of findings. All of these need fixing.
- A project set up with `crucible_init` must be ready for exploring: `crucible_init --explore` finds the build and dev/preview scripts and writes a skeleton of the "explore" and "runners" settings, so that the result is deterministic and the agent only corrects it.

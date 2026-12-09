---
id: "27094ec5-0ca1-4f27-93bc-d56e523b8cc0"
type: "need"
label: "Stages refine the whole model"
kind: "stakeholder-note"
source: "Product owner, 2026-10-19"
---

Radical Forge builds a model stage by stage, and every stage must refine the whole model, not only add its own part: creating the processes may find gaps in the whole model.

- Every stage's prompt carries a rule about gaps, and the stage's changes to earlier stages are tracked.
- Forge gives a gap report after each stage.
- Forge must add the gaps within the brief right away, but ask for the user's consent: after the stage, as a list to keep or reject.
- A Review stage at the end reviews the whole model.
- Forge in Studio must report the state: the stages are there, but the refinement should be shown too.
- When Forge starts and the folder is empty, it must make a baseline so the changes show in Studio, also for a folder with no git inside.

---
id: "4273bb3f-8209-47ce-abdd-26c701b5348e"
type: "need"
label: "Tests out of the model"
kind: "stakeholder-note"
source: "Product owner, 2026-11-02"
---

The architecture model is meant to stay generic, yet its scenarios name concrete tests of this repository, for example `test(apps/e2e/tests/hub/hub.spec.ts › concept wiki view) passed`. Test paths belong to the repository, not to the architecture.

What is needed:
- The binding of scenarios and fitness functions to tests goes into .radical/radical.json (under "verifies", beside "implements"); nothing of it stays in the model.
- A scenario passes when its bound tests pass, and Metrics keeps the metric conditions, in scenarios as in fitness functions.
- The whole change is made in one pull request.

Open concern: Who will check that the mapping of scenarios to tests is complete? Something has to make sure that every scenario and fitness function that needs tests is bound to them.

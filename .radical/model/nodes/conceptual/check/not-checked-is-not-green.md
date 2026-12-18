---
id: "a27c2179-e93e-45ab-942b-4f442014a21c"
type: "need"
label: "Not checked is not green"
kind: "stakeholder-note"
source: "Product owner, 2026-12-18"
---

In a new project the Inspector and radical check are green until the tests and the sensors run and the check is called again. That is misleading: green has to mean that what the model asks to be checked was checked.

- A third state beside passed and failed: the model is in order, and so many checks have not run.
- One line for it with the command that runs them, not a wall of errors; the checks that wait for tests counted apart from those that wait for measurements.
- radical check shows no tick for a check that left something out. Where check.json asks for the results, a check without them fails; a check of the model alone has an option that says so.
- A test bound to a scenario whose file the repository does not have is an error at once, before any test runs.

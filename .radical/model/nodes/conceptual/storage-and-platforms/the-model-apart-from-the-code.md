---
id: "85a99526-cd92-4de5-b437-4f3ef581df22"
type: "need"
label: "The model apart from the code"
kind: "stakeholder-note"
source: "Product owner, 2026-11-02"
---

The model must stay separate from the implementation: the model folder holds the architecture, and the repository's own settings and records live outside it. Four things of the repository are still in the model folder and must move out:

1. a fitness function's measure with an adapter's command line (paths, options);
2. check.json's test file globs and CI artifact names;
3. reviews.json with the reviews of manual fitness functions;
4. code paths in element descriptions that nothing checks.

After the move, the Inspector's Settings edit the moved settings in .radical/radical.json.

---
id: "2bbc001a-9b51-43af-ab6a-b6d2ff18b256"
type: "need"
label: "A tree checked once"
kind: "stakeholder-note"
source: "Product owner, 2026-11-26"
---

A tree of the source that has passed its tests and checks once should not be checked again needlessly. IsoStride changed its model of testing to a pipeline: it is done once, and later at the merge the source is checked, so as not to run it once more needlessly. radical check --from-ci already copes with this in the usual case: for a commit merged from a pull request it reads the reports of the pull request's run.
Q: What should radical.tools take from IsoStride's model (a tree checked once on the pull request is not checked again after the merge): its own CI the same way (a push to main with the same tree, by git's tree hash, only builds and deploys; the mark of a checked tree kept in GitHub, a cache or an artifact, without S3), --from-ci by the hash of the tree, the model in the Hub's CI/CD pipeline pack, or nothing for now?
A: The CI of radical.tools the same way.
Translated from Polish.

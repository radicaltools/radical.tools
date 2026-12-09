---
id: "2bbc001a-9b51-43af-ab6a-b6d2ff18b256"
type: "need"
label: "A tree checked once"
kind: "stakeholder-note"
source: "Product owner, 2026-11-26"
---

A tree of the source that has passed its tests and checks once should not be checked again needlessly. IsoStride changed its model of testing to a pipeline: it is done once, and later at the merge the source is checked, so as not to run it once more needlessly. radical check --from-ci already copes with this in the usual case: for a commit merged from a pull request it reads the reports of the pull request's run.

The CI of radical.tools has to work the same way: a tree checked once on the pull request is not checked again after the merge. A push to main with the same tree, by git's tree hash, only builds and deploys; the mark of a checked tree is kept in GitHub, a cache or an artifact, without S3.

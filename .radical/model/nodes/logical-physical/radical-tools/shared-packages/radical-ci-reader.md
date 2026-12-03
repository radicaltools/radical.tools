---
id: "5881ca2f-97e7-49c8-9a8c-4407cb94fc28"
type: "component"
label: "@radical/ci-reader"
technology: "TypeScript, @radical/common"
---

packages/ci-reader: reads a GitHub repository for Studio, with no DOM and no server. github.ts asks api.github.com (and raw.githubusercontent.com when it has no token) with fetch, keeps each answer with its ETag and reuses it on 304, reads a run's artifact with a token, asks many files in one request in GitHub's graph language, and reports the limit of requests. repositoryModel.ts finds the model's folder in the repository and reads its files, many in one request with a token and one by one without. Given what it read before, it asks only for the files whose version changed. ciResults.ts finds the CI runs that stand for the head of a branch, as radical check --from-ci does (the nearest commit a completed run tested, or whose pull request's head one did; each artifact from the latest run that kept it), and reads the test reports and radical-metrics files out of their artifacts with the parsers of @radical/common. zip.ts takes files out of an artifact's archive.

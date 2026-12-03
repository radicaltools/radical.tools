---
id: "391b7ed0-39ee-40cd-848b-0e42e27f65a5"
type: "fitness-fn"
label: "GitHub reader calls only GitHub"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

tools/github-reader.test.mjs lists every address named in the sources of packages/ci-reader and every place that asks the network: only the reader's github.ts asks, and only api.github.com and raw.githubusercontent.com; Studio's renderer names neither host and keeps the token's key in one module. The reader's own test checks that the token goes to api.github.com only. They run with the unit tests of every pull request.

---
id: "f54bb8c8-0c01-414b-8970-be102bd0e390"
type: "scenario"
label: "No host but GitHub"
given: "the sources of packages/ci-reader and of Studio's renderer"
then: "only the reader's module github.ts asks the network, and only api.github.com and raw.githubusercontent.com; Studio names neither host, and keeps the token's key in one module"
when: "every address they name and every place that asks the network is listed"
---

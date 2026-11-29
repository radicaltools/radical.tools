---
id: "2537f4b4-6b89-4b8d-bdea-92cd868f95a0"
type: "scenario"
label: "Baseline packs proposed"
given: "a Forge run whose description names no pipeline, test or release"
then: "CI/CD pipeline, Test strategy, Release and versioning and Code quality gate are proposed unchecked, beside the packs the description calls for, checked; only a pack the user checks is imported"
when: "the Requirements stage asks its questions"
---

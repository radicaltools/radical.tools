---
id: "3c2c7582-5178-4372-a396-249b4f6c3a9c"
type: "requirement"
label: "Fitness function dimensions"
action: "the metamodel shall give a fitness function a characteristic of ISO/IEC 25010, a scope (atomic or holistic), a cadence (triggered on an event: pull-request, nightly, weekly, release or deploy; continual; or temporal, every a given time), an invocation (automated or manual) and, when automated, a measure: a sensor of radical sense and its arguments, one measurement a line."
ears_type: "ubiquitous"
rationale: "The dimensions Building Evolutionary Architectures classifies fitness functions by, so the model says when a function runs, who runs it and what to run (ADR Fitness functions classified as the book does). Evidence: packages/common/src/metamodel/presets/governance.ts (FITNESS_CLASSIFICATION_PROPERTIES) Taking the characteristic from ISO/IEC 25010 is the model's decision."
---

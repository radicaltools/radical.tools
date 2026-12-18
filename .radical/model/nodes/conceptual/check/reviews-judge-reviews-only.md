---
id: "2d5367ef-7d34-4d6d-ad71-4cb4f4cdc533"
type: "requirement"
label: "Reviews judge reviews only"
action: "the system shall judge each condition a review matches and count every other metric condition among those not checked, in the one finding for measurements, as it does without reviews."
ears_type: "event-driven"
rationale: "A review is a person's statement about one fitness function, not a run of the sensors. Evidence: packages/common/src/check/notRun.ts, rules.ts"
trigger: "the model is checked with recorded reviews and without any measurement of a sensor"
---

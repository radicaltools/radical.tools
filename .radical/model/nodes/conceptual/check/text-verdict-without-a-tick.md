---
id: "f44ece6c-f211-4867-8074-813097df0f5e"
type: "requirement"
label: "Text verdict without a tick"
action: "end with a warning sign in place of the tick and say how many scenarios and fitness functions were not checked, and, in the output for GitHub, give an annotation for each checks-not-run finding"
ears_type: "event-driven"
rationale: "Evidence: packages/common/src/check/format.ts"
trigger: "radical check prints its result and something the model names was not checked"
---

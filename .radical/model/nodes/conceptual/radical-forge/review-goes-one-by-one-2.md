---
id: "4c385e5d-9d5b-4a9e-b048-1bd53b7986c8"
type: "scenario"
label: "Review goes one by one"
given: "a Forge run at its Review stage with a requirement no scenario verifies among the model's open gaps"
then: "each gap gets an AI call of its own whose prompt names only it; the requirement gets a scenario and is reported fixed with what the AI changed; the gaps the AI says do not apply are reported not applicable with its reason; the stage says it went through them one by one; at Finish the findings of the check go the same way and the check card shows what came of each"
when: "the Review stage is generated"
---

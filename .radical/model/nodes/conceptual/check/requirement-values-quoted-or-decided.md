---
id: "240d523e-81c1-45ee-bf85-c6de7dc30f0f"
type: "requirement"
label: "Requirement values quoted or decided"
action: "it shall report a warning on the requirement naming the values, and say to correct them to what the person said or name them in the rationale as the model's decision"
ears_type: "event-driven"
rationale: "A value no one said is the agent's assumption; it should be visible as one. The examples -18, 18, 900 seconds and 15 minutes are the model's decision."
trigger: "radical check or the Inspector checks a requirement that quotes its need and states a hard value (a number with its sign: -18 is not 18) that none of its quotes, those of the requirements it derives from, or its rationale hold in that form or another (one as 1, 900 seconds as 15 minutes)"
---
